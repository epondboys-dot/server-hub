'use strict';
// Machine maintenance combines the update scout and health readings. Only a direct owner
// confirmation in HQ can run the exact PA app batch. Scheduling never creates approvals.
const {randomBytes}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const pa=require('./pa-updates');
const LABEL='PA app maintenance';
const ttl=300000;
const preview=/^(?:maintenance(?: plan| status)?|(?:check|review) (?:all |my |all my )?(?:machines|computers)(?: for updates)?|what needs updating)[?!.]*$/i;
const matches=text=>preview.test(text.trim()) || /^(?:(?:confirm|cancel)\s+)?maintenance\b/i.test(text.trim());

// Reuse the desk status already read on the health tick. Compare only actual, newer
// apt-list snapshots. A login notice, missed reading or stale cache cannot clear a warning.
function observer(file,clock=Date.now){
  let sending=false;
  return async function observe(health,post){
    if(sending)return;
    const row=reading(health,'tradingserver','ts.packages');
    const valid=x=>x?.fromList===true && Number.isSafeInteger(x.at) && x.at<=clock() &&
      Number.isSafeInteger(x.packages) && x.packages>=0 && x.packages<100000 &&
      Number.isSafeInteger(x.security) && x.security>=0 && x.security<=x.packages;
    if(!valid(row?.counts)||clock()-row.counts.at>86400000)return;
    const {at,packages,security}=row.counts;
    let prior;
    try{prior=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
    if(valid(prior) && prior.at>=at)return;
    sending=true;
    try{
      if(valid(prior) && (prior.packages!==packages || prior.security!==security)){
        const reboot=row.restart===true?'restart pending':row.restart===false?'no restart flag':'restart unknown';
        await post('**tradingserver** · Ubuntu offers '+prior.packages+' → '+packages+
          ' · security labels '+prior.security+' → '+security+' · '+reboot+
          '. Package counts alone cannot verify an install. Use “maintenance” to check all machines.');
      }
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      fs.writeFileSync(file+'.tmp',JSON.stringify({at,packages,security,fromList:true}),{mode:0o600});
      fs.renameSync(file+'.tmp',file);
    }finally{sending=false;}
  };
}

function group(item){
  if(['skip','auto'].includes(item.level))return 'skipped or automatic';
  const label=item.key+' '+item.name;
  if(/tailscale|wireguard|vpn|openssh|sshd?|libssh|firewall|network|netplan|ufw|nftables|libnft|iptables|systemd|openssl|libssl|iproute|resolved|netfilter/i.test(label))return 'access sensitive';
  if(item.key==='restart')return 'restart pending';
  if(item.restart || item.driver || item.kind==='gpu' || /firmware|bios|kernel|linux-(image|modules|headers)|microcode/i.test(label))return 'restart or hardware review';
  if(item.level==='hold'||item.level==='later'||/node(js)?\b|python|ollama|docker|\bgit\b|powershell/i.test(label))return 'separate review';
  if(item.kind==='apt' || item.kind==='windows' || item.kind==='macos')return 'OS packages';
  return 'apps';
}
function reading(health,name,key){
  const m=health?.machines.find(m=>m.name===name);
  return m?.online?m.readings.find(r=>r.key===key):null;
}
function hasAlarm(health,name){
  const m=health?.machines.find(m=>m.name===name);
  return !m?.online || m.readings.some(r=>r.level==='bad');
}
function gate(health,now){
  const age=now-Date.parse(health?.at);
  if(!Number.isFinite(age)||age<0||age>ttl)return 'need fresh health readings';
  if(hasAlarm(health,'Jarvis')||hasAlarm(health,'PA PC'))return 'check health on Jarvis and PA';
  if(reading(health,'Jarvis','jarvis.backup')?.level!=='ok')return 'check Time Machine on Jarvis';
  if(reading(health,'PA PC','pa.sshStartup')?.ready!==true || reading(health,'PA PC','pa.desktop')?.level!=='ok')
    return 'check PA remote access and desktop sign-in';
  if(reading(health,'PA PC','pa.reboot')?.restart!==false)return 'check PA Windows restart status';
  return null;
}
// Throw away balances, positions and free text. Even a quiet report isn't permission to touch Ubuntu.
async function deskQuiet(remote,cfg){
  try{
    const result=await remote(cfg,'report',30000);
    const d=result.ok&&JSON.parse(result.out);
    if(d.report===true && d.running===true && d.mode==='paper' && d.hardOff===false && d.stopped===false){
      if(d.entriesEnabled===true || d.positions?.length || d.pendingOrders?.length)
        return false;
      if(d.entriesEnabled===false && Array.isArray(d.positions) && Array.isArray(d.pendingOrders))
        return true;
    }
  }catch{}
  return null;
}
async function deskNote(remote,cfg){
  const quiet=await deskQuiet(remote,cfg);
  if(quiet===true)return 'Desk reports entries off and no paper positions or pending orders. Recheck locally before Ubuntu work.';
  return quiet===false?'Hold server work · entries enabled or paper activity reported.':'Hold server work · verify desk status and orders first.';
}
// An incomplete list can arrive after a useful package count. Keep any named
// offers and restart warnings. A count never certifies a complete inventory.
function ubuntuCounts(row,at,source,boot,now,named){
  const old=row?.counts;
  const c=source?.counts;
  if(c?.fromList!==true||!Number.isSafeInteger(c.at)||c.at>now||now-c.at>=86400000||
     c.at<boot||!Number.isSafeInteger(c.packages)||c.packages<0||c.packages>=100000||
     !Number.isSafeInteger(c.security)||c.security<0||c.security>c.packages)return old;
  if(row?.partial&&named)return old;
  if(c.at<=(old?.at??(row?.partial?0:at)??0))return old;
  return c;
}
// The paired dashboard may poll frequently. Only project fixed labels, counts and ages
// from the scout and health tick. Never probe a host, send names from packages or expose approvals.
function dashboard(health,report=require('./software-updates').last(),now=Date.now()){
  const age=at=>Number.isSafeInteger(at)&&at>0&&at<=now?Math.floor((now-at)/60000):null;
  const healthAge=age(Date.parse(health?.at));
  const sample=healthAge!==null&&healthAge<15&&Array.isArray(health?.machines)?health:null;
  return ['Jarvis','PA PC','FL PC','tradingserver'].map(name=>{
    const h=sample?.machines.find(m=>m?.name===name);
    const healthMinutes=h?.online?age(h.observed??Date.parse(sample.at)):null;
    const readings=healthMinutes!==null&&healthMinutes<25&&Array.isArray(h.readings)?h.readings:[];
    const read=k=>readings.find(r=>r?.key===k);
    const row=Array.isArray(report?.machines)&&report.machines.find(m=>m?.machine===name);
    const pa=name==='PA PC',fl=name==='FL PC',ts=name==='tradingserver';
    const deferred=pa&&report?.deferred===true;
    const at=row&&!deferred?(row.observed??(fl?null:report.at)):null;
    const source=read('ts.packages');
    const named=ts&&Array.isArray(report?.items)&&report.items.some(i=>i?.machine===name&&i.key!=='restart');
    const cached=ts&&ubuntuCounts(row,at,source,readings.length?h.bootEstimate:0,now,named);
    const observed=cached?.at??at;
    const minutes=age(observed);
    const beforeBoot=minutes!==null&&readings.length>0&&age(h.bootEstimate)!==null&&h.bootEstimate>observed;
    const stale=minutes===null||minutes>=(fl?720:1440)||beforeBoot;
    const items=!stale&&!cached&&Array.isArray(report?.items)?report.items.filter(i=>i?.machine===name&&i.key!=='restart'):[];
    const count=n=>Number.isSafeInteger(n)&&n>=0&&n<100000;
    const validCounts=!stale&&cached&&count(cached.packages)&&count(cached.security)&&cached.security<=cached.packages;
    const partial=stale||!!cached||row?.partial!==false||!Array.isArray(report?.items);
    const urgent=validCounts?cached.security:items.filter(i=>i.level==='urgent').length;
    const offers=validCounts?cached.packages:items.filter(i=>!['auto','skip'].includes(i.level)).length;
    const access=items.filter(i=>group(i)==='access sensitive').length;
    const reboot=pa?read('pa.reboot'):fl?read('fl.reboot'):source;
    const freshRow=age(at)!==null&&age(at)<(fl?720:1440)&&!(readings.length&&h.bootEstimate>at);
    const preservePending=ts&&freshRow&&row.restart===true&&
      (source?.restart!==false||!(Date.parse(sample?.at)>at));
    const flag=preservePending?true:reboot?reboot.restart:freshRow?row?.restart:null;
    const restart=typeof flag==='boolean'?flag:null;
    const notes=[];
    if(deferred)notes.push('Scan deferred');
    else if(beforeBoot)notes.push('Scan predates startup · recheck updates');
    else if(stale)notes.push(minutes===null?'No scan':'Scan expired');
    else if(cached)notes.push(validCounts?offers+' packages · '+urgent+' security labels · counts only':'Package counts unknown');
    else{
      if(partial)notes.push('Partial scan');
      if(offers||!partial)notes.push(offers+' to review');
      if(urgent)notes.push(urgent+' urgent');
      if(access)notes.push(access+' affect remote access');
    }
    if(name!=='Jarvis')notes.push(restart===true?'Restart pending':restart===false?'No restart flag':'Restart unknown');
    if(!readings.length)notes.push(h?.online===false?'No recent response':'Health unavailable');
    else if(name==='Jarvis')notes.push(read('jarvis.backup')?.level==='ok'?'Time Machine current':'Check backup');
    else if(pa)notes.push(read('pa.sshStartup')?.ready===true?'SSH running':'Check SSH');
    else if(ts){
      notes.push(read('ts.desk')?.level==='ok'?'Desk service active':'Check desk');
      notes.push(read('ts.paper')?.level==='ok'?'Paper API responding':'Check paper API');
      if(read('ts.startup')?.level!=='ok')notes.push('Check server startup');
    }
    const alarm=readings.some(r=>r?.level==='bad'||r?.level==='warn');
    if(alarm)notes.push('Check health');
    const gap=partial||!readings.length||(name!=='Jarvis'&&restart===null)||
      (name==='Jarvis'&&read('jarvis.backup')?.level!=='ok')||(pa&&!read('pa.sshStartup')?.ready)||
      (ts&&['ts.desk','ts.paper','ts.startup'].some(key=>read(key)?.level!=='ok'));
    const state=alarm||urgent||restart===true?'attention':gap?'unknown':offers?'review':'clear';
    return {name,state,minutes,healthMinutes:readings.length?healthMinutes:null,notes};
  });
}
function brainAnswer(question,rows){
  if(!matches(question))return null;
  if(!preview.test(question.trim()))return 'Maintenance approvals and cancellations stay in Jarvis HQ. No action taken.';
  if(!rows?.length)return 'No saved machine readings. Send “maintenance” in Jarvis HQ to check.';
  return ['Saved checks only. Send “maintenance” in HQ for a fresh plan.',
    ...rows.map(m=>m.name+' · '+m.notes.join(' · '))].join('\n');
}
function summary(report,health,now=Date.now()){
  const lines=['**Machine maintenance** · read only'];
  const recent=now-Date.parse(health?.at);
  if(!(recent>=0 && recent<=15*60000))health=null;
  for(const row of report.machines){
    const items=report.items.filter(i=>i.machine===row.machine);
    const counts=new Map();
    for(const i of items){
      const key=group(i);
      counts.set(key,(counts.get(key)||0)+1);
    }
    const parts=[];
    if(row.machine==='PA PC' && report.deferred)parts.push('busy, scan deferred');
    else if(row.machine==='tradingserver'&&row.partial){
      const host=health?.machines.find(m=>m.name===row.machine);
      const c=ubuntuCounts(row,row.observed??report.at,reading(health,row.machine,'ts.packages'),
        host?.bootEstimate,now,items.some(i=>i.key!=='restart'));
      if(c&&!(host?.bootEstimate>c.at)&&c.at<=now&&now-c.at<86400000){
        parts.push(c.packages+' packages, '+c.security+' security labels · cached '+Math.floor((now-c.at)/60000)+' min ago, names unknown');
      }else parts.push('incomplete scan');
    }
    else if(row.partial)parts.push('incomplete scan');
    else if(!items.length)parts.push('no offers reported');
    const urgent=items.filter(i=>i.level==='urgent');
    if(urgent.length)parts.push(urgent.length+' urgent');
    for(const [key,n] of counts)parts.push(key==='restart pending'?key:n+' '+key);
    if(row.machine==='tradingserver'&&!counts.has('restart pending')&&reading(health,row.machine,'ts.packages')?.restart===true){
      parts.push('restart pending per health');
    }else if(row.machine!=='Jarvis' && typeof row.restart!=='boolean')parts.push('restart unknown');
    if(health && hasAlarm(health,row.machine))parts.push('check health');
    if(row.machine==='Jarvis')parts.push(reading(health,'Jarvis','jarvis.backup')?.level==='ok'?'Time Machine current':'verify backup');
    if(row.machine==='PA PC')parts.push(reading(health,'PA PC','pa.sshStartup')?.ready?'SSH running, automatic startup':'check remote access');
    if(row.machine==='FL PC')parts.push('local install only');
    if(row.machine==='tradingserver'){
      parts.push(reading(health,row.machine,'ts.desk')?.level==='ok'?'desk service active':'verify desk service');
      if(reading(health,row.machine,'ts.startup')?.level!=='ok')parts.push('verify startup settings');
      parts.push('protect Tailscale access');
    }
    lines.push('• **'+row.machine+'** · '+parts.join(' · '));
  }
  lines.push('Use “software updates” for details. Keep remote access, OS, driver and reboot work separate.');
  return lines.join('\n');
}

// The worker and the single-app controller already enforce the allowlist, source and identity.
// Narrow it further to strictly increasing, same-major numeric versions.
function small({from,to}){
  if(![from,to].every(v=>typeof v==='string' && /^\d{1,8}(?:\.\d{1,8}){1,5}$/.test(v)))return false;
  const a=from.split('.').map(Number),b=to.split('.').map(Number);
  if(a[0]!==b[0])return false;
  for(let i=1;i<6;i++){
    const diff=(b[i]||0)-(a[i]||0);
    if(diff)return diff>0;
  }
  return false;
}
function candidates(row,items,raw){
  if(!row||row.incomplete||row.restart!==false)return [];
  return pa.maintenanceApps(raw).filter(item=>small(item) && items.some(i=>i.machine==='PA PC' &&
    i.kind==='app' && i.key===item.id && i.level==='recommended' && i.from===item.from && i.to===item.to));
}
function controller(clock=Date.now){
  let pending=null,running=null;
  async function run(batch,ctx){
    const {worker,reply,verification}=ctx;
    const verified=[];
    let outcome='Finished';
    for(const item of batch.items){
      outcome='Stopped before '+item.id;
      if(batch.cancelled||clock()>=batch.until||ctx.blocked())break;
      const {row,raw}=await ctx.rescan();
      const eligible=candidates(row,row.items,raw);
      if(!eligible.some(i=>i.id===item.id && i.from===item.from && i.to===item.to)){
        outcome+=' · offer, idle state or restart readings changed';break;
      }
      const stop=gate(await ctx.health(),clock());
      if(stop){outcome+=' · '+stop;break;}
      if(batch.cancelled||clock()>=batch.until||ctx.blocked())break;
      const clear=verification.begin(item);
      if(!clear){outcome+=' · already awaiting verification';break;}
      outcome='Stopped at '+item.id+' · check the pending verification. No automatic retry.';
      let result;
      // No top-level id. Older workers only understand single-app requests and must refuse.
      try{result=String(await worker('installupdate',10*60000,JSON.stringify({maintenance:item,until:batch.until}))).trim();}
      catch{break;}
      if(result==='@@install blocked'){clear();outcome='Worker blocked '+item.id;break;}
      if(result!=='@@install installed')break;
      try{
        const raw=String(await worker('verifyupdate',90000,JSON.stringify(item))).trim();
        const receipt=JSON.parse(/^@@verified (\{.*\})$/.exec(raw)?.[1]);
        if(receipt.result!=='installed'||receipt.restart!==false)break;
        verified.push(item.id+' '+item.to);
        clear();
      }catch{break;}
      outcome='Stopped · verify PA health and remote access';
      const after=gate(await ctx.health(),clock());
      if(after){outcome='Stopped · '+after;break;}
      outcome='Finished · PA desktop, SSH and restart checks passed';
    }
    if(verified.length&&ctx.afterVerified&&!batch.cancelled){
      try{await ctx.afterVerified();}catch{outcome+=' · Inventory refresh unavailable';}
    }
    return reply(outcome+'. Verified updates · '+(verified.join(', ')||'none')+'. No reboot requested.');
  }
  return async function handle(text,ctx){
    const {owner,user,channel,home,guild,attachments,brain,reply}=ctx;
    if(!owner || !user || !channel || channel!==home || !guild || attachments || brain)return;
    const key=JSON.stringify([user,channel]);
    text=text.trim();
    if(/^cancel maintenance$/i.test(text)){
      if(pending?.key===key)pending=null;
      if(running?.key===key){
        running.cancelled=true;
        return reply('Stopping before the next app. An install already sent can still finish.');
      }
      return reply('No outstanding maintenance approval for you.');
    }
    if(running)return reply('A PA maintenance batch is already running.');
    if(preview.test(text)){
      const request={key};
      pending=request;
      const [{report,raw},health,note]=await Promise.all([ctx.scan(),ctx.health(),ctx.desk()]);
      if(request!==pending)return;
      const lines=[summary(report,health,clock()),note];
      const stop=ctx.busy()?'work or an update is active':gate(health,clock());
      const items=candidates(report.machines.find(m=>m.machine==='PA PC'),report.items,raw);
      if(stop||!items.length){
        pending=null;
        lines.push('No batch offered · '+(stop||'no eligible, closed PA apps verified')+'.');
      }else{
        const code=randomBytes(4).toString('hex');
        pending={key,items,code,until:clock()+ttl};
        lines.push('**PA apps only** · '+items.map(i=>i.id+' '+i.from+' → '+i.to).join(', '),
          'Save work and verify a PA backup yourself. Time Machine covers Jarvis only. No reboot. Within five minutes send `confirm maintenance '+code+' backup checked` or cancel maintenance.');
      }
      return reply(lines.join('\n'));
    }
    const match=/^confirm maintenance ([a-f0-9]{8}) backup checked$/i.exec(text);
    const batch=pending;
    if(!match||batch?.key!==key||batch.code!==match[1].toLowerCase()||clock()>=batch.until)
      return reply('No matching maintenance approval. Send “maintenance” for a fresh plan.');
    pending=null;
    if(ctx.busy())return reply('Work or an update is active. No install queued.');
    running=batch;
    try{
      return await ctx.exclusive(LABEL,reply,async()=>{
        if(running!==batch||batch.cancelled||clock()>=batch.until)return reply('Approval inactive. No install requested.');
        await reply('Rechecking PA before each approved app. Send “cancel maintenance” to stop before the next one.');
        return run(batch,ctx);
      });
    }finally{running=null;}
  };
}
module.exports={matches,group,summary,dashboard,brainAnswer,candidates,deskQuiet,deskNote,controller,handle:controller(),LABEL,observer,
  observe:observer(path.join(os.homedir(),'hub','software-updates','ubuntu-receipt.json'))};
