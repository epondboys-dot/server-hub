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
// Suite 5 (Dec 15): routes are scored after the same clean-up live routing applies (router-normalize).
const suite=createHash('sha256').update(JSON.stringify([cases,router.systemPrompt(),schema,5])).digest('hex').slice(0,12);
const {shape}=require('./router-normalize');
const fmt=v=>v==null?'none':String(v);
const none=v=>v==='none'||v===''||v===undefined?null:v;
// Live routing turns an "action" without a known action into chat (tasks.js step()); mirror that here.
const pick=v=>({intent:v.intent==='action'&&!none(v.action)?'chat':v.intent,action:none(v.action),project:none(v.project),task:none(v.task),request:typeof v.request==='string'?v.request:''});
// Field checks on the model's own answer (shape and types), before any clean-up.
function invalid(v,fields){
  if(!v||typeof v!=='object'||Array.isArray(v))return 'not an object';
  for(const key of Object.keys(v)){
    if(!Object.hasOwn(fields,key))return 'extra field '+key;
    const type=fields[key].type;
    if(type&&type!=='array'&&typeof v[key]!==type)return key+' is '+(v[key]===null?'null':typeof v[key]);
  }
  for(const k of ['intent','project','action'])if(!Object.hasOwn(v,k))return 'missing '+k;
  if(v.same_as&&v.same_as!=='none')return 'same_as '+v.same_as;
  return null;
}
function wrong(got,want,task){
  for(const k of ['intent','project','action'])if((got[k]??null)!==(want[k]??null))return k+' '+fmt(got[k])+' (want '+fmt(want[k])+')';
  if((got.task||null)!==(task||null))return 'task '+fmt(got.task)+' (want '+fmt(task||null)+')';
  return null;
}
// Why a case failed, or null when it passed. score() is exactly "no reason".
function explain(c,raw){
  let x;
  try{x=JSON.parse(raw);}catch{return /```/.test(String(raw))?'JSON inside a code fence':'not JSON';}
  const bad=invalid(x,schema.properties);
  if(bad)return bad;
  if(x.clarify)return 'asked to clarify';
  if(x.revise)return 'marked as a revision';
  if(x.corrects_previous)return 'marked as a correction';
  if(x.then!==undefined&&!Array.isArray(x.then))return 'then is not a list';
  for(const t of x.then||[]){const why=invalid(t,schema.properties.then.items.properties);if(why)return 'next step: '+why;}
  const shaped=shape(pick(x),(x.then||[]).slice(0,4).map(pick),c.text,x.order_matters===true);
  const steps=[shaped.main,...shaped.then].filter(s=>s.intent!=='chat'||!shaped.then.length);
  const want=c.next?2:1;
  if(steps.length!==want)return wrong(steps[0]||{},c.expected,c.task)||steps.length+' steps (want '+want+')';
  const first=wrong(steps[0],c.expected,c.task);
  if(first)return first;
  if(c.next){
    if(!shaped.orderMatters)return 'order not marked';
    const second=wrong(steps[1],c.next,c.nextTask);
    if(second)return 'second step: '+second;
  }
  return null;
}
const score=(c,raw)=>explain(c,raw)===null;
const clip=(raw,n=150)=>String(raw??'').replace(/[\x00-\x1f`]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
// Dec 15: the clipped JSON hid the part that failed (the next steps). Show the parsed route compactly instead.
function brief(raw){
  let x;
  try{x=JSON.parse(raw);}catch{return clip(raw);}
  if(!x||typeof x!=='object'||Array.isArray(x))return clip(raw);
  const set=v=>v!=null&&v!=='none'&&v!=='';
  const step=v=>!v||typeof v!=='object'?String(v):[v.intent,set(v.project)&&v.project,set(v.action)&&v.action,set(v.task)&&v.task]
    .filter(Boolean).join(' ')+(set(v.request)?' “'+String(v.request).slice(0,36)+'”':'');
  const parts=[step(x)];
  if(Array.isArray(x.then)&&x.then.length)parts.push('then '+x.then.length+': '+x.then.map(step).join(' | '));
  if('order_matters' in x)parts.push('order '+x.order_matters);
  if(set(x.clarify))parts.push('clarify “'+String(x.clarify).slice(0,40)+'”');
  for(const k of ['revise','corrects_previous','urgent'])if(x[k]===true)parts.push(k);
  return clip(parts.join(' · '),260);
}
function missReport(row,rechecked,raws=new Map()){
  const missed=row.samples.map((s,i)=>({...s,c:cases[i]})).filter(s=>!s.ok&&!s.error);
  const tally=(list,key)=>{const m=new Map();for(const x of list)m.set(key(x),(m.get(key(x))||0)+1);return [...m].sort((a,b)=>b[1]-a[1]);};
  const reasons=tally(missed,s=>s.why||'not recorded yet');
  const total=new Map(tally(cases,c=>c.group));
  const examples=reasons.slice(0,6).map(([why])=>missed.find(s=>(s.why||'not recorded yet')===why))
    .map(s=>'- '+s.c.group+' · “'+s.c.text+'”'+(s.c.focus!=='none'?' (focus '+s.c.focus+')':'')+' → '+(s.why||'?')+
      (raws.has(s.c)?'\n  `'+raws.get(s.c)+'`':''));
  return ['Router misses · '+row.name+'@'+row.digest.slice(0,8)+' · '+missed.length+' of '+row.samples.length+' missed'+
      (row.samples.some(s=>s.error)?' · '+row.samples.filter(s=>s.error).length+' runtime errors':'')+(rechecked?' · rechecked '+rechecked:''),
    'Reasons: '+reasons.slice(0,8).map(([why,n])=>why+' ×'+n).join(' · '),
    'By group: '+tally(missed,s=>s.group).map(([g,n])=>g+' '+n+'/'+total.get(g)).join(' · '),
    'Examples:',...examples,
    'Synthetic screen only. Nothing was changed.'].join('\n');
}
// Re-ask the failed cases of one installed model, record why each failed, and report.
async function misses(cfg,{dir=watch.directory(),tag,inventory,infer,signal}){
  const data=watch.read(dir,file);
  const canonical=n=>n.includes(':')?n:n+':latest';
  const name=canonical(tag||cfg.OLLAMA_FAST_MODEL||cfg.OLLAMA_MODEL||'qwen3:30b');
  if(!watch.valid(name))return 'Use an installed model tag, for example bakeoff screen misses qwen4:35b-a3b.';
  const model=(await inventory()).find(t=>t.name===name&&/^(sha256:)?[a-f0-9]{64}$/.test(t.digest)&&!t.remote_host&&!t.remote_model);
  if(!model)return name+' is not installed locally.';
  const digest=model.digest.replace(/^sha256:/,'');
  const row=data.suite===suite&&data.runs?.find(r=>r.name===name&&r.digest===digest);
  if(!row||row.samples.length<cases.length)return 'Finish the screen first: bakeoff screen'+(tag?' '+tag:'')+'.';
  // Raw answers stay in memory for this report; the saved screen keeps only the reason.
  const raws=new Map();
  async function ask(i){
    signal.throwIfAborted();
    const c=cases[i],s=row.samples[i],start=performance.now();
    let raw;
    try{raw=await infer(model.name,c);}catch{signal.throwIfAborted();return false;}
    const current=(await inventory()).find(m=>m.name===name);
    if(current?.digest!==model.digest)throw Error('Model revision changed');
    const ok=score(c,raw);
    s.ok=ok;s.ms=Math.round(performance.now()-start);
    if(ok)delete s.why;else{s.why=explain(c,raw)||'other';raws.set(c,brief(raw));}
    watch.save(dir,file,data);
    return true;
  }
  let rechecked=0;
  for(const [i,s] of row.samples.entries())if(!s.ok&&!s.error&&!s.why&&await ask(i))rechecked++;
  // One fresh answer per leading reason, so the report shows what the model actually said.
  const counts=new Map();
  for(const s of row.samples)if(!s.ok&&!s.error)counts.set(s.why,(counts.get(s.why)||0)+1);
  for(const [why] of [...counts].sort((a,b)=>b[1]-a[1]).slice(0,6)){
    const i=row.samples.findIndex(s=>!s.ok&&!s.error&&s.why===why);
    if(i>=0&&!raws.has(cases[i]))await ask(i);
  }
  return missReport(row,rechecked,raws);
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
      let ok=false,error=false,raw;
      try {raw=await infer(model.name,c);ok=score(c,raw);} catch {signal.throwIfAborted();error=true;}
      signal.throwIfAborted();
      const current=(await inventory()).find(m=>m.name===model.name);
      if(current?.digest!==model.digest || current.remote_host || current.remote_model)throw Error('Model revision changed');
      row.samples.push({group:c.group,ok,error,ms:Math.round(performance.now()-start),
        ...(!ok&&!error&&{why:explain(c,raw)||'other'})});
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
// Dec 16: the brain's agent roster shows the router's latest screen score for the active model.
function latest(model,dir=watch.directory()){
  const data=watch.read(dir,file);
  if(data.suite!==suite||!Array.isArray(data.runs))return null;
  const row=[...data.runs].reverse().find(r=>r.name===model&&Array.isArray(r.samples)&&r.samples.length);
  return row?{name:row.name,passed:row.samples.filter(s=>s.ok).length,total:row.samples.length,cases:cases.length}:null;
}
module.exports={screen,summary,misses,explain,cases,score,suite,latest};
