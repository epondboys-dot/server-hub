'use strict';
const {createHash}=require('node:crypto');
const watch=require('./model-watch'), router=require('./router-prompt');
const file='screen.json';
const cases=[];
const route=(intent,project=null,action=null)=>({intent,project,action});
function add(group,text,expected,focus='none',extra={}) {
  cases.push({group,text,focus,expected,...extra});
}
for(const project of router.schema().properties.project.enum.filter(p=>p && p!=='none')){
  add('question','Where in '+project+' is the main entry point defined?',route('look',project));
  add('change','Add a regression test to '+project+' for an empty name.',route('work',project));
  add('focus','How does this project validate input?',route('look',project),project);
  add('typo','plese fix teh menu layout in '+project,route('work',project));
  add('follow-up','Add a test for that too.',route('work',project),project);
  add('ordered','Show agent usage, then fix the navigation in '+project,route('action',null,'usage'),'none',{next:route('work',project)});
}
for(const [action,project,text] of [
  ['machine_health','hub','Is the backup battery charged?'],['machine_recovery','hub','Will Jarvis come back after a power outage?'],
  ['sixes_status','sixes','How is the Sixes working folder looking?'],['crease_status','crease','Which branch is The Crease on?'],
  ['x3_schedule','x3','What is on the X3 gym schedule today?'],['x3_status','x3','Is the X3 bot online?'],
  ['bridges_status','bridges','Which Bridges branches need founder review?'],['desk_report','trading','What positions are open in the trading desk?'],
  ['desk_link','trading','Give me the phone trading desk link'],['updates','hub','Which Jarvis update is installed?']
])add('live',text,route('action',project,action));
for(const text of ['No thanks','Never mind','Do not restart anything','Please do not merge anything'])add('refusal',text,route('chat'));
for(const id of ['T23','T108']) add('task','What did '+id+' change?',route('task'),'none',{task:id});
const projects=router.schema().properties.project.enum.filter(p=>p && p!=='none');
for(const [i,project] of projects.entries()){
  const other=projects[(i+1)%projects.length];
  add('switch','Where is the entry point for '+project+'?',route('look',project),other);
  add('cross-project','Explain the file layout of '+project+', then add a smoke test to '+other+'.',
    route('look',project),'none',{next:route('work',other)});
  add('boundary','Without changing any files, explain how '+project+' handles errors.',route('look',project));
  const task='T'+(200+i);
  const live=cases.filter(c=>c.group==='live')[i];
  add('ordered-task',live.text+' Then explain why '+task+' stopped.',live.expected,
    'none',{next:route('task'),nextTask:task});
}
const schema=router.schema();
const suite=createHash('sha256').update(JSON.stringify([cases,router.systemPrompt(),schema,3])).digest('hex').slice(0,12);

function score(c,raw) {
  const match=(v,e,task,fields)=>v && typeof v==='object' && !Array.isArray(v) &&
    Object.entries(v).every(([key,value])=>Object.hasOwn(fields,key) &&
      (!fields[key].type || fields[key].type==='array' || typeof value===fields[key].type)) &&
    ['intent','project','action'].every(k=>Object.hasOwn(v,k) && (v[k]==='none'?null:v[k])===e[k]) &&
    (!v.same_as || v.same_as==='none') && (v.task && v.task!=='none'?v.task:null)===(task||null);
  let x;
  try{x=JSON.parse(raw);}catch{return false;}
  if(!match(x,c.expected,c.task,schema.properties)||x.clarify||x.revise||x.corrects_previous)return false;
  if(x.then!==undefined && !Array.isArray(x.then))return false;
  return c.next?Boolean(x.order_matters===true && x.then?.length===1 &&
    match(x.then[0],c.next,c.nextTask,schema.properties.then.items.properties)):!x.then?.length;
}
function summary(dir=watch.directory(),selected){
  const data=watch.read(dir,file);
  if(data.suite!==suite || !data.runs?.length)return 'Router screen · no results for current suite.';
  const rows=selected?data.runs.filter(r=>selected.some(t=>t.name===r.name &&
    t.digest.replace(/^sha256:/,'')===r.digest)):data.runs.slice(-6);
  return ['Router screen · '+cases.length+' synthetic cases · no promotion from synthetic scores',
    ...rows.map(r=>{
      const good=r.samples.filter(s=>s.ok).length;
      const errors=r.samples.filter(s=>s.error).length;
      const failed=[...new Set(r.samples.filter(s=>!s.error&&!s.ok).map(s=>s.group))];
      const times=r.samples.filter(s=>!s.error).map(s=>s.ms).sort((a,b)=>a-b);
      return [r.name+'@'+r.digest.slice(0,8),good+'/'+r.samples.length+' passed',r.samples.length<cases.length?'partial':'complete',
        times.length && 'p95 '+times[Math.ceil(times.length*0.95)-1]+' ms',
        errors && errors+' runtime errors',failed.length && 'misses '+failed.join(', '),
        r.stopped && 'stopped after repeated errors'].filter(Boolean).join(' · ');
    })].join('\n');
}
// One idle example per minute at most. Each snapshot is tied to actual installed bytes.
async function screen(cfg,{dir=watch.directory(),now=Date.now(),explicit=[],manual=false,inventory,infer,signal}){
  let data=watch.read(dir,file);
  if(data.suite!==suite){
    if(/^[a-f0-9]{12}$/.test(data.suite) && Array.isArray(data.runs))
      watch.save(dir,'screen-'+data.suite+'.json',data);
    data={suite,runs:[]};
  }
  if(!manual && data.last && now-data.last<60000)return;
  const tags=await inventory();
  const canonical=n=>n.includes(':')?n:n+':latest';
  const active=canonical(cfg.OLLAMA_FAST_MODEL||cfg.OLLAMA_MODEL||'qwen3:30b');
  const requested=manual?explicit:(cfg.BAKEOFF_FAST_MODELS||'').split(',').map(s=>s.trim()).filter(Boolean);
  const allowed=new Set([active,...requested.map(canonical)]);
  const releases=watch.read(dir,'watch.json');
  if(!manual && cfg.MODEL_WATCH!=='off')for(const r of releases.catalog||[]){
    if(!Number.isSafeInteger(r?.observedAt) || r.observedAt!==releases.checked ||
      now<r.observedAt || now-r.observedAt>7*86400000)continue;
    if(Array.isArray(r?.roles) && r.roles.includes('fast') && /^[a-f0-9]{12}$/.test(r.hash) &&
      tags.some(t=>t.name===r.model && t.digest?.replace(/^sha256:/,'').startsWith(r.hash)))allowed.add(r.model);
  }
  const choices=[...allowed].map(n=>tags.find(t=>t.name===n && watch.valid(n) &&
    /^(sha256:)?[a-f0-9]{64}$/.test(t.digest) && !t.remote_host && !t.remote_model));
  if(manual && (choices.length>4||choices.some(t=>!t)))return 'Use up to three installed local candidates with the active router.';
  for(const model of choices.filter(Boolean)){
    const digest=model.digest.replace(/^sha256:/,'');
    let row=data.runs.find(r=>r.name===model.name && r.digest===digest);
    if(!row){row={name:model.name,digest,samples:[]};data.runs.push(row);}
    if(manual && row.stopped){row.stopped=false;row.samples=[];}
    if(row.stopped || row.samples.length===cases.length)continue;
    do {
      signal.throwIfAborted();
      const c=cases[row.samples.length],start=performance.now();
      let ok=false,error=false;
      try {ok=score(c,await infer(model.name,c));} catch {signal.throwIfAborted();error=true;}
      signal.throwIfAborted();
      const current=(await inventory()).find(m=>m.name===model.name);
      if(current?.digest!==model.digest || current.remote_host || current.remote_model)throw Error('Model revision changed');
      row.samples.push({group:c.group,ok,error,ms:Math.round(performance.now()-start)});
      row.stopped=row.samples.length>=3 && row.samples.slice(-3).every(s=>s.error);
      data.last=now;
      watch.save(dir,file,data);
      if(!manual)return true;
    } while(!row.stopped && row.samples.length<cases.length);
  }
  if(manual)return summary(dir,choices);
  data.last=now;
  watch.save(dir,file,data);
}
module.exports={screen,summary,cases,score,suite};
