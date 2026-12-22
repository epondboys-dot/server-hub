'use strict';
const fs=require('node:fs'),path=require('node:path');
const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',
  day:'2-digit',weekday:'short',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
function clock(now){
  const p=Object.fromEntries(eastern.formatToParts(now).map(({type,value})=>[type,value]));
  return {day:p.year+'-'+p.month+'-'+p.day,hm:p.hour+':'+p.minute,weekday:p.weekday};
}
function schedule(cfg){
  const x=cfg.X3_HELPERS!=='off';
  const digest=/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (.+)$/.exec(cfg.BRIDGES_DIGEST||'Mon 09:00');
  return {
    selfcheck:['Hub self-test',cfg.HUB_SELF_TEST!=='off' && '04:15'],
    quiz:['Knowledge check',cfg.HUB_KNOWLEDGE_CHECK!=='off' && '04:35'],
    backup:['PC checkpoint','02:00'],
    // Dec 17: software updates scout (owner: weekly digest plus urgent alerts).
    swurgent:['Urgent software updates',cfg.SOFTWARE_UPDATES!=='off' && (cfg.SOFTWARE_URGENT_TIME||'12:10')],
    swupdates:['Software updates digest',cfg.SOFTWARE_UPDATES!=='off' && (cfg.SOFTWARE_UPDATES_TIME||'17:40'),cfg.SOFTWARE_UPDATES_DAY||'Sun'],
    update:['Update check',cfg.AUTO_UPDATE!=='off' && (cfg.UPDATE_TIME||'03:15')],
    morning:['Morning report',cfg.BRIEFING_TIME||'07:30'],
    brief:['X3 brief',x && (cfg.X3_BRIEF_TIME||'07:00')],
    staff:['X3 staff reminder',x && cfg.X3_STAFF_REMINDER!=='off' && (cfg.X3_STAFF_REMINDER_TIME||'17:00')],
    drift:['X3 drift',x && (cfg.X3_DRIFT_TIME||'21:00')],
    week:['X3 weekly',x && (cfg.X3_WEEKLY_TIME||'18:00'),cfg.X3_WEEKLY_DAY||'Sun'],
    schedule:['X3 schedule',cfg.X3_SCHEDULE_ALERT!=='off' && (cfg.X3_ALERT_TIME||'20:00')],
    founders:['Bridges digest',cfg.BRIDGES_DIGEST!=='off' && (digest?.[2]||'invalid'),digest?.[1]]
  };
}
const valid=([,time,day])=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) &&
  (!day || /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/.test(day));
const states=['started','complete','failed','skipped','queued','partial','counts-only'];
const scout=k=>k==='swurgent'||k==='swupdates';
const minutes=hm=>Number(hm.slice(0,2))*60+Number(hm.slice(3));
// The owner briefing and local checks can catch up. Never replay a claimed attempt,
// including a partial post, and never carry a job across an Eastern date.
const grace=k=>k==='morning'?15:['quiz','selfcheck'].includes(k)?9:0;
function due(k,time,hm){
  const late=minutes(hm)-minutes(time);
  return late>=0 && late<=grace(k);
}
function create(dir,cfg,log=console.error){
  const jobs=schedule(cfg),active=new Set(),faults=new Set();
  const file=k=>path.join(dir,k+'.json');
  function read(k){
    try{
      const r=JSON.parse(fs.readFileSync(file(k),'utf8'));
      if(typeof r.day!=='string' || !/^\d{4}-\d\d-\d\d$/.test(r.day)||
        new Date(r.day).toISOString().slice(0,10)!==r.day || !states.includes(r.state)||(r.state==='counts-only'&&!scout(k)))throw Error();
      return r;
    }catch(e){if(e.code==='ENOENT')return null;throw Error('Unreadable schedule record');}
  }
  function save(k,day,state){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    fs.writeFileSync(file(k)+'.tmp',JSON.stringify({day,state}),{mode:0o600});
    fs.renameSync(file(k)+'.tmp',file(k));
  }
  // One launchd bot. Persist before dispatch so an interrupted post cannot
  // fire again after a restart, including the repeated hour in November.
  async function run(k,slot,work){
    const job=jobs[k];
    if(!Object.hasOwn(jobs,k)||!valid(job)||!due(k,job[1],slot.hm)||
      (job[2]&&job[2]!==slot.weekday)||active.has(k))return;
    active.add(k);
    try{
      const last=read(k);
      if(last && last.day>=slot.day)return;
      save(k,slot.day,'started');
      let state;
      try{
        require('./security-station').allow('schedule',k);
        const result=await work();
        if(result==='counts-only'&&!scout(k))throw Error('Invalid schedule result');
        state=['queued','skipped','partial','counts-only'].includes(result)?result:'complete';
      }catch{state='failed';log('Scheduled job failed · '+k);}
      save(k,slot.day,state);
      faults.delete(k);
    }catch{
      faults.add(k);
      log('Schedule record unavailable · '+k);
    }finally{active.delete(k);}
  }
  function inspect(now=new Date()){
    const slot=clock(now);
    return Object.entries(jobs).map(([k,job])=>{
      const [label,time,day]=job;
      if(time===false)return {line:label+' · off',issue:false};
      if(!valid(job))return {line:label+' · invalid schedule',issue:true};
      const prefix=label+' · '+(day?day+' ':'')+time;
      try{
        if(faults.has(k))throw Error();
        const r=read(k);
        if(r && r.day>slot.day)return {line:prefix+' · record dated in the future',issue:true};
        const late=(!day||day===slot.weekday) && time<slot.hm && (!r || r.day<slot.day);
        const recovering=late && due(k,time,slot.hm);
        const result=r?.state==='started'?(active.has(k)?'running':'completion unknown'):r?.state;
        const line=prefix+' · '+(!r?'no record':r.day+' '+(result==='counts-only'?'checked · Ubuntu counts only, verify packages on server':result))+
          (recovering?' · catch-up window open':late?' · no attempt recorded today':'');
        return {line,issue:Boolean(late && !recovering || ['failed','partial','completion unknown'].includes(result))};
      }catch{return {line:prefix+' · record unavailable',issue:true};}
    });
  }
  const report=now=>inspect(now).map(r=>r.line);
  const issues=now=>inspect(now).filter(r=>r.issue).map(r=>r.line);
  // Security Station shows the fixed labels only: never dates, states or record text.
  const labels=Object.values(jobs).map(([label])=>label);
  const attention=now=>[...new Set(inspect(now).flatMap((r,i)=>r.issue?[labels[i]]:[]))];
  return {run,report,issues,attention};
}
module.exports={clock,create,schedule};
