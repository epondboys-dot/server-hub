'use strict';
const {execFile}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const services=['jarvis-bot','ollama','x3-bot','jarvis-learn','hub-update'];
function probe(name){
  return new Promise(resolve=>execFile('/bin/launchctl',['print','system/com.pondboys.'+name],
    {timeout:4000,maxBuffer:256*1024},(error,out)=>resolve(error?null:out)));
}
function service(name,out){
  if(!out)return name+' · unverified';
  const state=out.match(/^\s*state = (.+)$/m)?.[1].trim();
  const exit=out.match(/^\s*last exit code = (-?\d+)/m)?.[1];
  const scheduled=['jarvis-learn','hub-update'].includes(name);
  const status=state==='running'?'running':!state?'loaded, state unknown':
    scheduled?'loaded, idle':'not running';
  return name+' · '+status+(exit && exit!=='0' && state!=='running'?' · last exit '+exit:'');
}
function age(at,now){
  const ms=now-Date.parse(at);
  if(!Number.isFinite(ms)||ms<0)return 'unverified';
  return ms<3600000?Math.floor(ms/60000)+'m ago':Math.floor(ms/3600000)+'h ago';
}
function indexStatus(file,now){
  if(!fs.existsSync(file))return 'Search index · no record';
  let db;
  try{
    db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true});
    const rows=db.prepare("SELECT key,value FROM meta WHERE key IN ('learnedAt','learnProgress')").all();
    const data=Object.fromEntries(rows.map(r=>[r.key,r.value]));
    let p;
    try{p=JSON.parse(data.learnProgress||'{}');}catch{}
    const count=db.prepare('SELECT count(*) n FROM chunks').get().n;
    const freshness=age(data.learnedAt,now);
    return ['Search index',count+' passages','published '+freshness,
      now-Date.parse(data.learnedAt)>36*3600000 && 'over 36h old',
      data.learnProgress && !['working','complete','failed'].includes(p?.state) && 'progress unavailable',
      p?.state==='failed' && 'last refresh failed',
      p?.state==='working' && now-Date.parse(p.at)>2*3600000 && 'no progress recorded for over 2h',
      p?.state==='working' && 'last progress '+age(p.at,now)].filter(Boolean).join(' · ');
  }catch{return 'Search index · unreadable';}finally{db?.close();}
}
function healthStatus(cfg,lastHealth,now=Date.now(),uptime=process.uptime()){
  if(cfg.HEALTH_CHECKS==='off')return 'off';
  if(!lastHealth)return uptime>1500?'no reading after 25m':'awaiting first reading';
  const elapsed=now-Date.parse(lastHealth.at);
  if(!Number.isFinite(elapsed)||elapsed<0)return 'reading time unverified';
  return 'last reading '+age(lastHealth.at,now)+(elapsed>1500000?' · overdue':'');
}
async function report({cfg,jobs,tasks,lastHealth,version,recovery,now=Date.now(),home=os.homedir(),read=probe}){
  const readings=await Promise.all(services.map(async name=>service(name,await read(name).catch(()=>null))));
  const dir=path.join(home,'hub','bakeoff');
  const practice=cfg.BAKEOFF_BACKGROUND!=='off';
  const since=practice && require('./model-bakeoff').practiceStart(dir,now);
  let fast=[];
  try{if(practice)fast=fs.readdirSync(dir);}catch(e){if(e.code!=='ENOENT')fast=null;}
  return ['Jarvis brain · '+(/^[a-f0-9]{7,64}$/.test(version)?version.slice(0,7):'unknown version')+' · uptime '+Math.floor(process.uptime()/60)+'m',
    ...readings,
    'Health polling · '+healthStatus(cfg,lastHealth,now),
    'External monitoring · '+(require('./operations-watch').configured(cfg)<0?'invalid or duplicate IDs, disabled':require('./operations-watch').configured(cfg)+' configured, delivery unverified'),
    indexStatus(process.env.KB_DIR?path.join(process.env.KB_DIR,'kb.sqlite'):path.join(home,'hub','knowledge','kb.sqlite'),now),
    ...(recovery?['Startup index check · '+recovery]:[]),
    'Practice · '+(!practice?'off':'plans '+(since===null?'awaiting comparison':Number.isFinite(since)?'armed':'paused, invalid start record')+
      ' · routes '+(!fast?'unverified':fast.some(f=>/^\d{4}-\d\d-\d\d-fast\.md$/.test(f))?'armed':'awaiting comparison')),
    'Autopilot · '+(tasks.autopilot.summary()?'goals recorded':'no goals')+' · '+tasks.autopilot.budget(),
    'Scheduled jobs · Eastern · latest recorded attempt',...jobs.report(now),
    'Queued means requested. Use update status to verify installation.'].join('\n');
}
module.exports={report,service,indexStatus,healthStatus};
