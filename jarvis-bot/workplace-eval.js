'use strict';
// Dec 16 test pass (owner: "start running tests for the agents ... I want to know what tests well and doesn't").
// Grades every job and project that has lessons, with the local model only, on a COPY of the workplace
// (~/hub/workplace/eval-agents.json) so the running bot's own state is never overwritten.
// Run on Jarvis: node workplace-eval.js [limit-per-agent] [--research]
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadEnv}=require('./bot-settings');
const cfg=loadEnv(path.join(os.homedir(),'.jarvis-bot.env'),{required:false});
const wiring=require('./workplace-wiring'),workplace=require('./workplace');
const limit=Math.max(1,Math.min(30,Number(process.argv[2])||12));
const withTools=process.argv.includes('--research');
const heat=require('./heat-guard');
const dir=path.join(os.homedir(),'hub','workplace'),copy=path.join(dir,'eval-agents.json');
(async()=>{
  const w=wiring.create({cfg,usageFile:path.join(os.homedir(),'hub','usage.jsonl')});
  try{fs.copyFileSync(path.join(dir,'agents.json'),copy);}catch{}
  const wp=workplace.create({file:copy,ask:w.ask,judge:w.judge,filesOf:w.filesOf,diffOf:w.diffOf,contextOf:w.contextOf,research:withTools?w.research:undefined});
  const st=JSON.parse(fs.readFileSync(path.join(os.homedir(),'hub','tasks','tasks.json'),'utf8'));
  const all=w.lessons(Object.values(st.tasks||{}));
  const t0=Date.now(),log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);
  const targets=all.filter(l=>!l.contextOnly);
  log('lessons',targets.length);
  const s=wp.load(),combos=new Map();
  for(const l of targets)if(l.job!=='build')combos.set(l.project+'-'+l.job,{project:l.project,job:l.job,n:(combos.get(l.project+'-'+l.job)?.n||0)+1});
  const report=[];
  for(const [id,{project,job,n}] of combos){
    // Heat safety (Dec 16): a test run is background work. Wait while Jarvis is warm or hotter, up to 20 minutes.
    for(let i=0;i<20&&await heat.currentLevel({cfg}).catch(()=>0)>=1;i++){log('warm: waiting a minute');await new Promise(r=>setTimeout(r,60000));}
    s.agents[id]||={id,name:id,job,project,status:'trial',by:'test pass',created:Date.now(),prompt:workplace.PROMPTS[job](project)};
    s.agents[id].prompt=workplace.PROMPTS[job](project);
    const r=await wp.audit(id,all,{limit,fresh:false});
    const a=r.agent;
    report.push({id,lessons:n,enough:n>=workplace.JOBS[job].min,status:a.status,runs:a.score.runs,passed:a.score.passed,
      graded:Object.fromEntries(Object.entries(a.graded||{}).map(([k,g])=>[k,{pass:g.pass,how:g.how,note:g.note,looked:g.looked}]))});
    log(id,a.score.passed+'/'+a.score.runs,'('+n+' lessons)');
  }
  fs.writeFileSync(path.join(dir,withTools?'last-eval-research.json':'last-eval.json'),JSON.stringify({at:Date.now(),grader:workplace.GRADER,tools:withTools,minutes:Math.round((Date.now()-t0)/60000),lessons:targets.length,report},null,1),{mode:0o600});
  log('done in',Math.round((Date.now()-t0)/60000),'min');
})().catch(e=>{console.error('eval failed:',e.message);process.exit(1);});
