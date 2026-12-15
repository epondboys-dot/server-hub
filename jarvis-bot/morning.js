'use strict';
const path=require('node:path'),os=require('node:os');

// Isolate independent sources. A failed section must not suppress the other
// readings, leak an exception to chat or look like a successful full report.
async function compose(day,{cfg,tasks,jobs,channelId,needsYou,statusText,health,version,
  bakeoff=require('./model-bakeoff'),screen=require('./model-screen'),watch=require('./model-watch')}){
  const parts=['**Good morning. Daily briefing '+day+'**'];
  const unavailable=[];
  async function attempt(label,read){
    try{return await read();}
    catch{unavailable.push(label);return null;}
  }
  async function include(label,read){
    const text=await attempt(label,read);
    if(text)parts.push(text);
  }
  const reading=await attempt('fresh machine health',health);
  await attempt('GitHub merge reconciliation',()=>tasks.reconcileMerged(cfg,true,{reportGaps:true}));
  await include('daily tasks',()=>tasks.dailyDigest());
  if(tasks.allTasks)await include('specialists',()=>{
    const s=require('./specialists'),data=s.analyze(tasks.allTasks(),channelId);
    if(data.some(p=>p.roles.length))return s.report(data);
  });
  if(cfg.CALENDAR_BRIEF==='on')await include('personal calendar',()=>require('./gmail').calendar());
  if(tasks.projectScan && cfg.PROJECT_SCAN!=='off')await include('project checks',()=>tasks.projectScan(cfg,channelId,version));
  await include('machine status',()=>statusText(reading));
  await include('schedule records',()=>{
    const issues=jobs.issues();
    return issues.length?'Scheduled work to review · Eastern\n'+issues.join('\n'):'';
  });
  await include('standing decisions',()=>tasks.autopilot.decisions(channelId));
  await include('project follow-up',()=>tasks.autopilot.projectReport(channelId,{alerts:true}));
  await include('plan practice',()=>bakeoff.practiceSummary());
  await include('routing practice',()=>bakeoff.routeSummary(cfg,tasks.loadPhrases()));
  if(cfg.MODEL_SCREEN!=='off')await include('model screening',()=>screen.summary());
  if(cfg.MODEL_WATCH!=='off')await include('model watch',async()=>watch.report(await watch.refresh(cfg),true));
  await include('owner notes',()=>{
    const notes=needsYou();
    return notes?'**Needs you**\n'+notes:'';
  });
  for(const file of [tasks.USAGE_FILE,path.join(os.homedir(),'hub','health.jsonl')])
    await attempt('log maintenance',()=>tasks.trimLog(file,60));
  if(unavailable.length)parts.splice(1,0,'Partial report · unavailable here · '+[...new Set(unavailable)].join(', '));
  return {text:parts.join('\n\n'),partial:Boolean(unavailable.length)};
}
module.exports={compose};
