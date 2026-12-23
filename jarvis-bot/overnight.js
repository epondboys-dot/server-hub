'use strict';
// One evening at a time. Only the approved Hub and isolated Mac Crease
// goals in the preview may use extra slots. No new permission to edit or publish.
const {clock}=require('./brain-jobs');
const HOUR=3600000;
const normal={starts:4,calls:12};
const trial={starts:8,calls:20};

// The UTC offset can change between the preview and the next morning.
function endAt(at){
  const {day,hm}=clock(new Date(at));
  if(hm>='08:00' && hm<'18:00')return 0;
  const noon=Date.parse(day+'T12:00:00Z')+(hm>='18:00'?24*HOUR:0);
  return clock(new Date(noon)).hm==='08:00'?noon:noon+HOUR;
}

function create({state,projects,now,save,configured,authorized}){
  const previews=new Map();
  function current(){
    const r=state.autopilot?.overnight,at=now();
    if(configured()!==normal.calls || !Number.isSafeInteger(r?.from) || r.from>at || at-r.from>15*HOUR ||
       !r.user || !r.channel || !(r.keys?.hub || r.keys?.crease) ||
       !Number.isSafeInteger(r.until) || at>=r.until || r.until!==endAt(r.from))return null;
    return r;
  }
  function scope(user,channel){
    const keys={};
    for(const name of ['hub','crease']){
      const j=state.autopilot?.jobs?.[name];
      if(!j || j.name!==name || j.user!==user || j.channel!==channel || j.repo!==projects[name] ||
         j.drafts || j.paused || j.until<=now() || !j.independentReview || !j.goalReview ||
         name==='crease' && !j.isolated || !authorized(j))continue;
      keys[name]=j.key;
    }
    return keys;
  }
  function covers(j){
    const r=current();
    return !!(r && j && state.autopilot.jobs?.[j.name]===j && j.key && r.keys?.[j.name]===j.key && j.user===r.user && j.channel===r.channel &&
      scope(r.user,r.channel)[j.name]===j.key);
  }
  function cancel(){
    previews.clear();
    if(state.autopilot)delete state.autopilot.overnight;
  }
  function command(text,{user,channel}){
    const key=channel+'/'+user;
    if(/^stop autopilot overnight$/i.test(text)){
      cancel();
      return save()===true?'Overnight limits off. Existing work and rolling counts retained.':
        'Overnight limits disabled in memory. Save failed. Check storage before restart.';
    }
    const active=current();
    if(active)return 'Overnight limits already active until <t:'+active.until/1000+':F>. No extension.';
    if(!/^((confirm )?autopilot overnight)$/i.test(text))return null;
    const pending=previews.get(key);
    previews.delete(key);
    const at=now(),until=endAt(at);
    if(!until)return 'Overnight trials are available from 6 pm to 8 am Eastern.';
    if(configured()!==normal.calls)return 'Custom or disabled paid limits are unchanged. Overnight trial unavailable.';
    const keys=scope(user,channel);
    if(!Object.keys(keys).length)return 'No eligible approved Hub or Mac Crease goals here.';
    if(/^autopilot overnight$/i.test(text)){
      previews.set(key,{at,until,keys});
      return ['One night for '+Object.keys(keys).join(' and ')+' · existing local goals only.',
        'Up to 8 starts and 20 paid agent attempts per rolling 24h, including prior usage. At 8 am Eastern <t:'+until/1000+':F> the caps return to 4 and 12. Counts stay.',
        'One job at a time, 15 minutes between starts. No new starts midnight to 5 am Eastern. No automatic push, merge or deployment.',
        'Send `confirm autopilot overnight` within five minutes or `stop autopilot overnight` to cancel.'].join('\n');
    }
    if(!pending || at<pending.at || at-pending.at>=300000 || pending.until!==until ||
       JSON.stringify(keys)!==JSON.stringify(pending.keys))return 'Request a fresh `autopilot overnight` preview here.';
    state.autopilot.overnight={user,channel,keys,from:at,until};
    try{
      if(save()===true){
        previews.clear();
        return 'Overnight limits enabled for '+Object.keys(keys).join(' and ')+'. Send `stop autopilot overnight` to restore normal limits early.';
      }
    }catch{ /* Never use an unsaved increase. */ }
    cancel();
    return 'Could not save the trial. Normal limits retained.';
  }
  return {command,covers,current,cancel};
}
module.exports={create,trial,normal};
