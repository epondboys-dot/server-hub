'use strict';

const {mask}=require('./training');
const MAX=20;
const TTL=10*60000;

function parse(input) {
  const text=input.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\s+/g,' ')
    .replace(/^(?:please |can you |could you )+/,'')
    // Autocorrect can add a trailing r. Only recover an explicit single PR
    // preview, never a confirmation, project change, range or install.
    .replace(/^merger (pr\s*#?\s*\d+)$/,'merge $1')
    // Phone shorthand belongs to the same preview path as "merge 116".
    .replace(/^(confirm )?merge(?=(?:pr\s*)?#?\d)/,'$1merge ');
  if(/^(?:cancel|stop) (?:the )?(?:merge |update )?batch$/.test(text)) return {cancel:true};
  const match=/^(confirm )?(merge and (?:update|install)|merge|update|install|execute|apply) (.+)$/.exec(text);
  if(!match) return null;
  const [,confirm,verb,rest]=match;
  const suffix=/ (?:and|then|and then) (?:update|install)(?: jarvis| the hub)?$/;
  const update=verb!=='merge' || suffix.test(rest);
  const range=rest.replace(suffix,'').replace(/^(?:all |the |of |jarvis |hub |server-hub |updates? |pull requests? |prs? |from )+/,'');
  const numbers=/^(?:pr\s*)?#?\s*(\d+)(?:\s*(?:[-–—]|through|thru|to)\s*(?:pr\s*)?#?\s*(\d+))?$/.exec(range);
  if(!numbers) return null;
  const first=Number(numbers[1]),last=Number(numbers[2] || first);
  if(!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first<1 || last<first || last-first>=MAX)
    return {error:'Choose an ascending range of up to '+MAX+' Jarvis PRs, for example “merge 76 through 83”.'};
  const label=numbers[2]?first+'-'+last:String(first);
  return {first,last,label,update,confirm:Boolean(confirm),single:!numbers[2] && !update};
}

function create({request,slug,now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  const pending=new Map();
  let busy=false;
  let activeKey,stopped;
  const read=n=>request('GET',slug+'/pulls/'+n);
  function inspect(pr,n,earlier) {
    if(pr.number!==n || pr.base?.repo?.full_name?.toLowerCase()!==slug.toLowerCase() ||
       pr.head?.repo?.full_name?.toLowerCase()!==slug.toLowerCase() ||
       !/^[a-f0-9]{40}$/.test(pr.head.sha) || !pr.head.ref) throw Error('unexpected repository or revision');
    if(pr.merged) {
      if(pr.base.ref!=='main') throw Error('already merged outside main');
    } else {
      if(pr.state!=='open' || pr.draft) throw Error('closed or draft');
      if(pr.base.ref!=='main' && !earlier.some(p=>p.branch===pr.base.ref && p.sha===pr.base.sha))
        throw Error('base is outside this range or has changed');
      if(pr.mergeable===false) throw Error('merge conflict');
    }
    return {n,branch:pr.head.ref,sha:pr.head.sha,base:pr.base.ref,merged:pr.merged,author:pr.user?.login || '?',
      title:mask(pr.title).replace(/[\r\n`]/g,' ').slice(0,85),files:pr.changed_files};
  }
  function check(pr,item,earlier) {
    const latest=inspect(pr,item.n,earlier);
    if(latest.sha!==item.sha || latest.branch!==item.branch || (item.merged && !latest.merged) ||
      (latest.base!==item.base && latest.base!=='main')) throw Error('changed since preview');
    return latest;
  }
  async function run(action,{user,channel,owner,update}) {
    if(!owner || !user || !channel) return null;
    if(action.error) return action.error;
    const key=channel+'/'+user;
    if(action.cancel) {
      pending.delete(key);
      if(activeKey===key) {
        stopped=true;
        return 'Stopping after the current GitHub request. Completed merges stay in main.';
      }
      return 'Cleared any pending batch preview here.';
    }
    if(busy) return 'A Jarvis PR batch is already running. Wait for its result.';
    const prior=pending.get(key);
    const command='merge '+action.label+(action.update?' and update':'');
    if(action.confirm && (!prior || prior.command!==command || now()>=prior.expires))
      return 'Preview this exact range here first with `'+command+'`.';
    pending.delete(key);
    busy=true;
    activeKey=key;
    stopped=false;
    function proceed() {
      if(stopped) throw Error('cancelled');
    }
    let current,stage='reading GitHub';
    const done=[];
    try {
      const items=[];
      for(let n=action.first;n<=action.last;n++) {
        current=n;
        const pr=await read(n);
        proceed();
        items.push(action.confirm?check(pr,prior.items[n-action.first],items):inspect(pr,n,items));
      }
      if(!action.confirm) {
        const lines=items.map(p=>'#'+p.n+' · '+(p.merged?'already merged':p.author+' · '+p.sha.slice(0,8)+' · '+p.files+' files')+
          (p.base==='main'?'':' · retarget '+p.base+' → main')+' · '+p.title);
        if(items.every(p=>p.merged) && !action.update) return 'All PRs in '+action.label+' are already merged into main.';
        pending.set(key,{command,items,expires:now()+TTL});
        return ['**'+slug+' → main** · merge in order',...lines,
          action.update?'After the full range, queue one standard hub update from latest main, including X3.':'Merge only. Installation stays separate.',
          'Send `confirm '+command+'` within 10 minutes or `cancel batch`.'].join('\n');
      }
      for(const [index,item] of items.entries()) {
        proceed();
        current=item.n;
        if(item.merged) continue;
        const url=slug+'/pulls/'+current;
        const earlier=items.slice(0,index);
        stage='rechecking GitHub';
        let pr=await read(current);
        proceed();
        let latest=check(pr,item,earlier);
        if(latest.merged) continue;
        if(latest.base!=='main') {
          stage='retargeting the stacked PR';
          // GitHub may have already moved the base, or applied our request
          // before the response was lost. Reconcile by reading, never replay.
          try { await request('PATCH',url,{base:'main'}); } catch { /* verify below */ }
          proceed();
          pr=await read(current);
          for(let retry=0;retry<3;retry++) {
            proceed();
            latest=check(pr,item,earlier);
            if(latest.base==='main') break;
            await wait(1500);
            proceed();
            pr=await read(current);
          }
          proceed();
          if(check(pr,item,earlier).base!=='main') throw Error('retarget unconfirmed');
        }
        stage='waiting for GitHub checks';
        // Retargeting a stack can start a fresh CI run. Keep checking the
        // previewed revision and cancellation while GitHub computes readiness.
        let ready=false;
        for(let retry=0;retry<=36;retry++) {
          proceed();
          latest=check(pr,item,earlier);
          if(latest.merged) break;
          if(latest.base==='main' && pr.mergeable===true && pr.mergeable_state==='clean') {
            const ci=await require('./github-checks').inspect(request,slug,item.sha);
            proceed();
            if(ci.ok) { ready=true; break; }
            if(!ci.pending || retry===36) { stage=ci.label; throw Error('CI'); }
          }
          if(retry===36 || pr.mergeable_state==='unstable') break;
          await wait(5000);
          proceed();
          pr=await read(current);
        }
        latest=check(pr,item,earlier);
        proceed();
        if(latest.merged) continue;
        if(!ready) throw Error('checks or approvals pending');
        stage='merging the previewed revision';
        try { await request('PUT',url+'/merge',{sha:item.sha,merge_method:'merge'}); }
        catch { /* the server may have merged before disconnecting */ }
        proceed();
        let merged=check(await read(current),item,earlier);
        for(let retry=0;!merged.merged && retry<3;retry++) {
          proceed();
          await wait(1500);
          proceed();
          merged=check(await read(current),item,earlier);
        }
        if(!merged.merged || merged.base!=='main') throw Error('merge unconfirmed');
        done.push('#'+current);
      }
      current=null;
      proceed();
      stage='queuing the update';
      if(action.update && await update()===false) return 'PRs merged, but the update queue failed. Send `update` to retry installation.';
      return ['Jarvis PRs '+action.label+' are merged into main.',done.length?'Merged now '+done.join(', ')+'.':'All were already merged.',
        action.update?'Requested one hub update when idle.':'Send `update` to install.'].join(' ');
    } catch(error) {
      if(stopped) return 'Batch stopped. Check GitHub for the last request. Confirmed merges here · '+(done.join(', ') || 'none')+'.';
      const reason=/^(unexpected repository or revision|already merged outside main|closed or draft|base is outside this range or has changed|merge conflict|changed since preview|checks or approvals pending|merge unconfirmed)$/.test(error.message)?error.message:stage;
      return ['Stopped'+(current?' at #'+current:'')+' · '+reason+'.',done.length?'Confirmed merges '+done.join(', ')+'.':'',
        'Check GitHub and repeat `'+command+'` for a fresh preview. Already merged PRs are skipped.'].filter(Boolean).join(' ');
    } finally { busy=false; activeKey=null; }
  }
  return {run};
}

module.exports={parse,create};
