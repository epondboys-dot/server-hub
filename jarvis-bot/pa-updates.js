'use strict';
// Direct owner text in HQ only. No model-generated selection or automatic retry.
const apps=['7zip.7zip','VideoLAN.VLC','Notepad++.Notepad++'];
const version=/^\d+(?:\.\d+){1,5}$/;
const guid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const syntax='Send "install pa update" with one ID (7zip.7zip, VideoLAN.VLC, Notepad++.Notepad++ or KB followed by digits).';
const matches=text=>/^(?:confirm\s+)?install\s+pa\s+updates?\b/i.test(text.trim());
function scan(out){
  const line=String(out).split(/\r?\n/).find(l=>l.startsWith('@@updates '));
  let report;
  try{report=JSON.parse(line.slice(10));}catch{return null;}
  return report;
}
function select(out,id){
  const report=scan(out);
  if(report?.rebootPending!==false)return null;
  if(!Array.isArray(report.apps)||!Array.isArray(report.wu))return null;
  if(apps.includes(id)){
    const rows=report.apps?.filter?.(a=>a?.id===id);
    const a=rows?.[0];
    if(rows?.length===1 && !report.appsError && version.test(a.version) && version.test(a.available) &&
        a.version!==a.available && a.source==='winget')
      return {id,from:a.version,to:a.available};
  }else{
    const rows=report.wu?.filter?.(u=>'KB'+u?.kb===id);
    const u=rows?.[0];
    if(rows?.length===1 && u.eligible===true && guid.test(u.uid) && Number.isSafeInteger(u.rev) && u.rev>0)
      return {id,uid:u.uid,rev:u.rev};
  }
  return null;
}
function controller(now=Date.now){
  const pending=new Map();
  return async function handle(text,{user,channel,owner,worker,busy,exclusive,reply,verification=require("./pa-verification")}){
    if(!owner||!user||!channel)return;
    const key=JSON.stringify([user,channel]);
    const match=/^(confirm )?install pa update ([a-z0-9+.]+)(?: ([a-f0-9]{8}))?$/i.exec(text.trim());
    const id=apps.find(a=>a.toLowerCase()===match?.[2].toLowerCase())||match?.[2].toUpperCase();
    if(!match||(!apps.includes(id)&&!/^KB\d{6,8}$/.test(id))||!!match[1]!==!!match[3])return reply(syntax);
    if(busy())return reply('Work is running. Try again when idle.');
    if(!match[1]){
      const request={};
      pending.set(key,request);
      const out=await worker('updates',240000);
      if(pending.get(key)!==request)return;
      const report=scan(out);
      if(report&&typeof report.rebootPending!=='boolean')return reply('PA update blocked. Windows restart status is unknown. Check Windows Update on the desktop before retrying. Nothing installed.');
      const item=select(out,id);
      if(!item)return reply(/"rebootPending":\s*true/.test(out)?'PA PC needs a restart first. No install requested.':
        'No single eligible PA update found. Check software updates and worker version. Nothing installed.');
      const code=require('node:crypto').randomBytes(4).toString('hex');
      pending.set(key,{item,code,until:now()+300000});
      const change=item.to?item.from+' → '+item.to:'Windows security or critical update, revision '+item.rev;
      return reply('Install '+id+' on PA PC only ('+change+')? Save work first. No reboot requested. Within 5 minutes send '+"`"+'confirm install pa update '+id+' '+code+"`");
    }
    const p=pending.get(key);
    if(!p?.item||p.item.id!==id||p.code!==match[3].toLowerCase()||now()>=p.until)
      return reply('No matching PA preview. Nothing installed.');
    pending.delete(key);
    return exclusive('PA update '+id,reply,async()=>{
      if(now()>=p.until)return reply('PA preview expired. Nothing installed.');
      let clear;
      try{clear=verification.begin(p.item);}
      catch{return reply('Unable to save the PA follow-up. No install requested.');}
      if(!clear)return reply('Already verifying this PA update. No additional install requested.');
      try{await reply('Requesting '+id+' on PA PC. I will report the result here.');}
      catch(e){clear();throw e;}
      let result='';
      try{result=String(await worker('installupdate',65*60000,JSON.stringify(p.item)));}catch{}
      const status=new Map([['installed','installed'],['restart','installed, restart needed'],['blocked','blocked before install'],['unchanged','previous version still detected. No automatic retry.']]);
      const code=/^@@install (installed|restart|blocked|unchanged)$/.exec(result.trim())?.[1];
      if(code==='blocked')clear();
      return reply('PA PC '+id+' · '+(status.get(code)||'outcome unknown.')+
        (code==='blocked'?'':' I will check the installed version when idle.'));
    });
  };
}
function maintenanceApps(out){
  const report=scan(out);
  if(!Array.isArray(report?.idleApps))return [];
  return apps.filter(id=>report.idleApps.includes(id)).map(id=>select(out,id)).filter(Boolean);
}
module.exports={matches,controller,handle:controller(),maintenanceApps};
