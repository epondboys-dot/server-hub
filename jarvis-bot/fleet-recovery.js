'use strict';
// Compare successive boot readings, refresh only the affected machine and verify the paper desk.
// The health tick never authorizes installs, reboots, orders or changes to the saved pause.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scout=require('./software-updates');
const minute=60000;
const names=['tradingserver','PA PC','Jarvis','FL PC'];
const stamp=(at,now)=>Number.isSafeInteger(at)&&at>0&&at<=now;
const read=(host,key)=>host.readings.find(r=>r.key===key);

function describe(host,report){
  const row=report?.machines.find(m=>m.machine===host.name);
  const items=report?.items.filter(i=>i.machine===host.name&&i.key!=='restart')||[];
  const notes=[];
  const ok=key=>read(host,key)?.level==='ok';
  if(host.name==='tradingserver'){
    notes.push('SSH responding',ok('ts.desk')?'desk service active':'check desk service');
    notes.push(ok('ts.startup')?'startup checks passed':'startup settings unverified');
    if(!ok('ts.paper'))notes.push('paper controls unverified');
    if(!ok('ts.research'))notes.push('check paper research');
  }else if(host.name==='PA PC'){
    notes.push(read(host,'pa.sshStartup')?.ready?'SSH running':'check SSH',
      ok('pa.desktop')?'desktop signed in':'check sign-in');
  }else if(host.name==='Jarvis'){
    notes.push(ok('jarvis.backup')?'Time Machine current':'check backup',
      ok('jarvis.ollama')?'Ollama responding':'check Ollama');
  }else notes.push('reporter responding');
  if(host.name!=='Jarvis'){
    const key={'tradingserver':'ts.packages','PA PC':'pa.reboot','FL PC':'fl.reboot'}[host.name];
    const restart=read(host,key)?.restart;
    notes.push(restart===true||row?.restart===true?'restart pending':
      restart===false&&row?.restart===false?'no restart flag':'restart unverified');
  }
  if(!row||row.partial)notes.push('update scan incomplete');
  else notes.push(items.length+' offers');
  const urgent=items.filter(i=>i.level==='urgent').length;
  if(urgent)notes.push(urgent+' urgent');
  return notes.join(' · ');
}

function create(dir=path.join(os.homedir(),'hub','software-updates'),clock=Date.now){
  const file=path.join(dir,'recovery.json');
  let running=false;
  function save(rows){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    fs.writeFileSync(file+'.tmp',JSON.stringify(rows),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
  }
  async function tick(cfg,health,deps,post){
    if(running||cfg.HEALTH_CHECKS==='off'||cfg.SOFTWARE_UPDATES==='off')return;
    const now=clock(),at=Date.parse(health?.at);
    if(!stamp(at,now)||now-at>15*minute||!Array.isArray(health.machines))return;
    running=true;
    try{
      let prior;
      try{prior=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
      const rows={},due=[];
      for(const name of names){
        const h=health.machines.find(m=>m.name===name);
        const old=prior?.[name];
        const valid=stamp(old?.seen,now)&&stamp(old.boot,old.seen);
        if(valid)rows[name]=old;
        const seen=h?.observed??at;
        if(!h?.online||!Array.isArray(h.readings)||!stamp(seen,now)||now-seen>=25*minute||
           !stamp(h.bootEstimate,seen)||(valid&&seen<old.seen))continue;
        // Rounded uptimes vary by six minutes. A new estimate must also
        // be compatible with a reboot since the previous observation.
        const margin=name==='FL PC'||name==='tradingserver'?8*minute:minute;
        const changed=valid&&h.bootEstimate>old.boot+margin&&h.bootEstimate>=old.seen-margin;
        const row=rows[name]=changed?{boot:h.bootEstimate,since:now,tries:0,next:now}:
          valid?old:{boot:h.bootEstimate};
        row.seen=seen;
        if(!stamp(row.since,now))continue;
        if(now-row.since>12*60*minute){
          await post(name+' · Post-boot checks expired. Run maintenance for current readings.');
          rows[name]={boot:row.boot,seen};
        }else if(row.next<=now)due.push({h,row});
      }
      save(rows);
      // FL never receives a command. Pick up a newer reporter
      // snapshot between full scans even when no reboot was detected.
      let fl;
      try{fl=deps.flPc?.();}catch{/* A late FL push must not block the server. */}
      const oldFl=scout.last(dir)?.machines?.find(m=>m.machine==='FL PC');
      if(stamp(fl?.at,now)&&fl.at>(oldFl?.observed||0)&&fl.at>=rows['FL PC']?.boot&&now-fl.at<12*60*minute)
        await scout.refreshHost('FL PC',cfg,{dir,now,flPc:()=>fl});
      if(!due.length||deps.busy())return;
      for(const {h,row} of due){
        const name=h.name;
        if(name==='FL PC'&&(!stamp(fl?.at,now)||fl.at<row.boot))continue;
        row.next=now+10*minute;
        save(rows);
        let report;
        try{
          report=name==='FL PC'?scout.last(dir):await scout.refreshHost(name,cfg,{...deps,dir,now});
        }catch{}
        const scan=report?.machines.find(m=>m.machine===name);
        if(!stamp(scan?.observed,clock())||scan.observed<row.boot||scan.counts?.at<row.boot)report=null;
        const server=name==='tradingserver';
        let quiet=false;
        if(server&&read(h,'ts.desk')?.level==='ok'){
          try{quiet=await require('./machine-maintenance').deskQuiet(deps.remote,cfg);}catch{}
        }
        const verified=report&&!scan.partial&&(!server||quiet&&read(h,'ts.paper')?.level==='ok'&&read(h,'ts.startup')?.level==='ok');
        if(!verified&&++row.tries<3){save(rows);return;}
        const note=server?(quiet===true?' · paper entries off, no positions or pending orders, studies idle':
          ' · hold server work, check paper entries, positions, orders and studies'):'';
        await post('**'+name+'** · New boot observed · '+describe(h,report)+note+'. No changes requested.');
        rows[name]={boot:row.boot,seen:row.seen};
        save(rows);
        return;
      }
    }finally{running=false;}
  }
  return {tick};
}
module.exports={create};
