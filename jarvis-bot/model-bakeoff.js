'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { mask, DIR, mayLearn, withoutProjectHint } = require('./training');
const research = require('./research-check');
const router = require('./router-prompt');
const routerScreen = require('./model-screen');
// Standalone owner phrases never authorize extra steps or changes to earlier tasks.
function singleRoute(answer,expected) {
  return routerScreen.score({expected},answer);
}

// Only recognized labels can appear in diagnostics. Never echo arbitrary model output.
const routeFields=router.schema().properties;
function routeResult(answer) {
  const value = JSON.parse(answer);
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      !['intent','action','project'].every(k => Object.hasOwn(value,k) && routeFields[k].enum.includes(value[k])))
    throw Error('Invalid route fields');
  return Object.fromEntries(['intent','action','project'].map(k => [k,value[k] === 'none' ? null : value[k]]));
}
function diagnostic(value) {
  return mask(JSON.stringify(value)).replace(/@/g, '@\u200b').slice(0,1200);
}

let controller;
function stop() { controller?.abort(); }
const hub = () => path.join(os.homedir(), 'hub', 'bakeoff');
// Operational screening floor, not a statistical confidence guarantee.
const MIN_FAST_CASES = 20;
const MIN_FAST_ACCURACY = 0.9;
const MIN_AGENT_CASES=10;
const digestOf=(models,name)=>models.find(m=>tag(m.name)===name)?.digest?.replace(/^sha256:/,'');
function evidence(role,cases,results,stable) {
  const agent=role==='agent';
  const minimum=agent?MIN_AGENT_CASES:MIN_FAST_CASES;
  const floor=agent?0.8:MIN_FAST_ACCURACY;
  if(!stable)return 'Model revisions missing or changed during testing.';
  if(cases.length<minimum)return 'Need '+minimum+' held-out owner examples for '+role+'.';
  if(results.some(r=>r.errors))return 'Incomplete generation or scoring.';
  if(results.length<2)return 'No second candidate tested.';
  const ranked=[...results].sort((a,b)=>b.ownerPassed-a.ownerPassed);
  const best=ranked[0];
  if(best.ownerPassed<floor*cases.length || best.ownerPassed===ranked[1].ownerPassed)return 'No unique leader above the owner accuracy floor.';
  if(agent && !best.researchPassed)return 'The leader did not pass all research checks.';
  if(!agent && best!==results[0] && best.regressions>0)
    return 'The leader lost '+best.regressions+' previously correct held-out routes. Review misses before switching.';
  return {pick:best.name};
}
const gb = bytes => (bytes / 1e9).toFixed(1) + ' GB';
const tag = name => name.includes(':') ? name : name + ':latest';
function roles(cfg) {
  const base = cfg.OLLAMA_MODEL || 'qwen3:30b';
  return { fast: cfg.OLLAMA_FAST_MODEL || base, agent: cfg.OLLAMA_AGENT_MODEL || base,
    research:cfg.OLLAMA_RESEARCH_MODEL||'',
    repair:require('./repair-specialist').model(cfg),
    reviewer: cfg.OLLAMA_REVIEW_MODEL || cfg.OLLAMA_AGENT_MODEL || base,
    embeddings: cfg.KB_EMBED_MODEL || 'nomic-embed-text', vision: cfg.OLLAMA_VISION_MODEL || 'qwen3-vl:8b' };
}

async function request(cfg, route, body, timeout = 5000) {
  const url = cfg.OLLAMA_URL || 'http://127.0.0.1:11434';
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(url)) throw Error('Loopback Ollama required');
  const res = await fetch(url + '/api/' + route, { redirect: 'error', signal: cfg.benchmarkSignal ? AbortSignal.any([cfg.benchmarkSignal,AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  if (!res.ok) throw Error('Local Ollama HTTP ' + res.status);
  return res;
}

async function localTag(cfg,name) {
  const info = await (await request(cfg,'show',{model:name})).json();
  if (info.remote_model || info.remote_host || !info.details?.family || /cloud/i.test(name)) throw Error('Installed local weights required');
  return name;
}

function eligible(e) {
  const meta = e?.meta;
  if (!meta?.key || !Array.isArray(e.messages) || e.messages.length !== 3 ||
      !['system','user','assistant'].every((role,i) => e.messages[i]?.role === role && typeof e.messages[i].content === 'string')) return false;
  return mayLearn({...meta,text:JSON.stringify(e)}) && e.messages.every(m=>mayLearn({text:m.content}));
}

// Hash the task family or normalized phrase, independent of verdict, answer and collection date.
function heldOut(e) {
  const group = e.meta.task || e.meta.key.replace(/:(?:plan|do|look)$/, '');
  return createHash('sha256').update(group.trim().toLowerCase().replace(/\s+/g,' ')).digest().readUInt32BE() % 5 === 0;
}

function examples(file = path.join(DIR, 'examples.jsonl')) {
  if (!fs.existsSync(file)) return [];
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  // The legacy plan template lists every project on its WRONG PROJECT instruction line.
  // Drop only this template instruction before checking for excluded project content.
  for (const e of rows) {
    if (e?.meta?.kind === 'plan' && typeof e.messages?.[1]?.content === 'string')
      e.messages[1].content = withoutProjectHint(e.messages[1].content);
  }
  return rows.filter(eligible);
}
function verifiedRoutes(rows) {
  const groups = new Map();
  const fields = router.schema().properties;
  for (const e of rows) {
    if (e.meta.kind!=='route' || e.meta.verdict!=='owner taught') continue;
    const phrase=e.messages[1].content.trim().toLowerCase().replace(/\s+/g,' ');
    if (!phrase || e.meta.key.trim().toLowerCase().replace(/\s+/g,' ')!=='phrase:'+phrase) continue;
    let route;
    try { route=routeResult(e.messages[2].content); } catch { continue; }
    if(!singleRoute(e.messages[2].content,route))continue;
    if (!fields.intent.enum.includes(route.intent) || !fields.project.enum.includes(route.project) || (route.intent !== 'action' && route.action !== null) || (route.intent==='action' && !Object.hasOwn(router.ACTIONS,route.action))) continue;
    const old=groups.get(phrase);
    if (!old) groups.set(phrase,{e,route,conflict:false});
    else if (!isDeepStrictEqual(route,old.route)) old.conflict=true;
  }
  return [...groups.values()].filter(g=>!g.conflict).map(g=>g.e);
}
function readiness(file) {
  const routes=verifiedRoutes(examples(file));
  const held=routes.filter(heldOut).length, training=routes.length-held;
  return 'Verified router phrases: '+held+'/20 held out for evaluation, '+training+'/300 outside the holdout for training. Missing '+Math.max(0,20-held)+' evaluation and '+Math.max(0,300-training)+' training phrases. Fine-tuning requires owner approval.';
}
function casesFor(role,file) {
  const rows=examples(file);
  if (role==='fast') return verifiedRoutes(rows).filter(heldOut);
  return rows.filter(e => heldOut(e) && ((e.meta.kind === 'plan' && ['claude','codex'].includes(e.meta.agent) && ['approved','rejected'].includes(e.meta.verdict)) ||
      (e.meta.kind === 'look' && ['accepted','approved'].includes(e.meta.verdict) && citations(e.messages[2].content).length)));
}

function citations(s) {
  return [...new Set(s.match(/[\w./-]+\.\w+:\d+\b/g) || [])].sort();
}

async function generate(cfg, model, e) {
  const started = performance.now();
  const res = await request(cfg, 'chat', { model, messages: e.meta.kind === 'route'
      ? [{role:'system',content:router.systemPrompt()}, {role:'user',content:'Current focus project: '+(cfg.syntheticFocus||'none')+'\nNew message: ' + e.messages[1].content}]
      : e.messages.slice(0,2), stream: true, think: cfg.benchmarkThinking || false,
    ...(e.meta.kind === 'route' && { format: router.schema() }),
    // Thinking tokens count toward num_predict: give a thinking trial the same room for its visible answer.
    options: { temperature: 0, num_predict: cfg.benchmarkThinking ? 3500 : 1500, num_ctx: 8192 } }, 180000);
  let pending = '', answer = '', first, end;
  function line(s) {
    if (!s.trim()) return;
    const j = JSON.parse(s);
    if (j.error) throw Error('Local generation failed');
    if (j.message?.content) { first ??= performance.now() - started; answer += j.message.content; }
    if (j.done) end = j;
  }
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop();
    lines.forEach(line);
  }
  line(pending);
  if (!end || !answer.trim()) throw Error('Incomplete generation');
  return { answer, first, tokens: end.eval_count || 0, ns: end.eval_duration || 0 };
}

function validComparison(result) {
  const rows=result.scores;
  return Array.isArray(rows) && rows.length>0 && rows[0]?.name===result.incumbent &&
    new Set(rows.map(r=>r?.name)).size===rows.length &&
    rows.every(r=>typeof r?.name==='string' && /^[a-z0-9][\w./:-]*$/i.test(r.name) &&
      Number.isSafeInteger(r.ownerTotal) && r.ownerTotal===rows[0].ownerTotal &&
      Number.isSafeInteger(r.ownerPassed) && r.ownerPassed>=0 && r.ownerPassed<=r.ownerTotal &&
      Number.isSafeInteger(r.errors) && r.errors>=0 &&
      (r.researchPassed===undefined || typeof r.researchPassed==='boolean'));
}
function validTime(at,now){
  return typeof at==='string' && Date.parse(at)<=now && new Date(at).toISOString()===at;
}
async function modelReview(cfg,dir=hub(),now=Date.now()) {
  const file=path.join(dir,'model-evidence.jsonl');
  const installed=(await (await request(cfg,'tags')).json()).models;
  const records=new Map();
  if(fs.existsSync(file))for(const line of fs.readFileSync(file,'utf8').split('\n')){
    if(!line.trim())continue;
    let row;
    try{row=JSON.parse(line);}catch{}
    // An interrupted append could have superseded either role. Never revive earlier advice.
    if(!['fast','agent'].includes(row?.role)){
      for(const role of ['fast','agent'])records.set(role,{});
    }else records.set(row.role,row);
  }
  const assigned=roles(cfg);
  const lines=['Model review · installed roles and held-out comparisons'];
  for(const [role,name] of Object.entries(assigned)){
    if(!name)continue;
    const active=tag(name);
    const result=records.get(role);
    let note='separate evaluation required';
    if(['fast','agent'].includes(role)) {
      if(!result)note='no comparison saved yet';
      else if(result.version!==1 || !validTime(result.at,now) || !validComparison(result))
        note='invalid comparison, retest';
      else if(role==='fast' && (result.routerSuite!==routerScreen.suite || result.scores.some(r=>!Number.isSafeInteger(r.regressions)||r.regressions<0||r.regressions>r.ownerTotal)))
        note='routing tests changed, rerun bakeoff fast';
      else if(result.stable!==true || result.incumbent!==active || result.scores.some(s=>!/^[a-f0-9]{64}$/.test(s.digest)||digestOf(installed,s.name)!==s.digest))
        note='assignment or weights changed, rerun comparison';
      else if(now-Date.parse(result.at)>30*86400000)note='comparison older than 30 days, retest';
      else {
        const decision=evidence(role,{length:result.scores[0].ownerTotal},result.scores,true);
        if((decision.pick||null)!==result.recommendation)note='comparison no longer supports saved advice, retest';
        else note=decision.pick ? (decision.pick===active?'incumbent led last comparison':'review candidate '+decision.pick+' before any switch') : decision;
        note+=' · '+result.at.slice(0,10)+' · '+result.scores.map(s=>s.name+' '+s.ownerPassed+'/'+s.ownerTotal).join(', ');
      }
    }
    lines.push(role+' · '+active+' · '+(digestOf(installed,active)?note:'missing or unverified installation'));
  }
  for(const role of ['coding','vision','embeddings']){
    const record=require('./model-watch').read(dir,'role-'+role+'.json');
    if(!fs.existsSync(path.join(dir,'role-'+role+'.json')))continue;
    const incumbent=tag(assigned[role==='coding'?'agent':role]);
    if(record.role!==role || !validTime(record.at,now) || !require('./role-benchmarks').validRecord(record) ||
       record.rows[0].name!==incumbent || record.rows.some(r=>digestOf(installed,r.name)!==r.digest) ||
       now-Date.parse(record.at)>30*86400000)lines.push(role+' · stale screen, retest');
    else lines.push(require('./role-benchmarks').format(record));
  }
  return lines.join('\n');
}

async function inventory(cfg) {
  const { models } = await (await request(cfg,'tags')).json();
  const assigned = Object.entries(roles(cfg));
  const uses = lastUses();
  return models.map(m => {
    const jobs = assigned.filter(([,name]) => name && tag(name) === tag(m.name)).map(([role]) => role);
    const used = uses.get(tag(m.name)) || 'unknown';
    return m.name + ' · ' + gb(m.size) + ' · ' + (jobs.join(', ') || 'unassigned') + ' · last observed ' + used;
  }).join('\n')+'\n'+require('./knowledge').modelStatus()+'\nLocal agent thinking: '+(require('./local-agent').thinkFor(cfg) || 'off')+' (OLLAMA_AGENT_THINK)';
}

function lastUses() {
  const log = path.join(hub(), 'last-use.json');
  return new Map(fs.existsSync(log) ? Object.entries(JSON.parse(fs.readFileSync(log,'utf8'))) : []);
}
function markUse(model) {
  fs.mkdirSync(hub(), {recursive:true,mode:0o700});
  const uses = lastUses();
  uses.set(tag(model), new Date().toISOString());
  const file = path.join(hub(),'last-use.json'), tmp = file + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(uses)), {mode:0o600});
  fs.renameSync(tmp,file);
}

// Owner, Dec 3: health listed only the model loaded in memory (qwen3:30b) next to 42 GB on disk, and "agent probe" /
// "fast probe" without saying which model does which job. Now: what each job uses, what's installed, what's loaded.
async function health(cfg) {
  const [v,p,tags] = await Promise.all(['version','ps','tags'].map(async route => (await request(cfg,route)).json()));
  const installed = new Map((tags.models || []).map(m => [m.name, m]));
  const have = name => installed.has(name) || installed.has(tag(name));
  const chosen = roles(cfg);
  const result = [{key:'jarvis.ollama', label:'Ollama ' + v.version + ', loaded now', level:'ok',
    value:p.models.map(m => m.name + ' ' + gb(m.size_vram)).join(', ') || 'nothing loaded (loads on first use)'}];
  const bytes = p.models.reduce((sum,m)=>sum + (Number(m.size_vram) || 0),0);
  result.push({key:'jarvis.modelMemory',label:'Loaded model memory',value:gb(bytes),
    level:bytes > (+cfg.MODEL_MEMORY_WARN_GB || 38)*1e9 ? 'warn' : 'ok'});
  const jobs = [['agent','Main brain (answers, local agent)'],['fast','Fast helper (routing, quick chat)'],['reviewer','Reviewer'],
    ['vision','Eyes (screenshots)'],['embeddings','Memory search']];
  if(chosen.repair)jobs.push(['repair','Repair specialist']);
  const probed = new Map();
  for (const [role,label] of jobs) {
    const model = chosen[role];
    if (!model) { result.push({key:'jarvis.role.' + role,label,value:'not set up',level:'info'}); continue; }
    if (!have(model)) { result.push({key:'jarvis.role.' + role,label,value:model + ': NOT INSTALLED',level:'bad'}); continue; }
    if (role === 'repair' || role === 'vision' || role === 'embeddings') { result.push({key:'jarvis.role.' + role,label,value:model + ' (installed, loads when needed)',level:'ok'}); continue; }
    if (!probed.has(model)) {
      let ok = false;
      try {
        if (/cloud/i.test(model)) throw Error();
        const reply = await (await request(cfg,'chat',{model:await localTag(cfg,model),stream:false,think:false,
          messages:[{role:'user',content:'Reply OK.'}],options:{num_predict:8}},30000)).json();
        ok = Boolean(reply.message?.content?.trim());
        if (ok) markUse(model);
      } catch {}
      probed.set(model, ok);
    }
    const ok = probed.get(model);
    result.push({key:'jarvis.role.' + role,label,value:model + (ok ? ': answering' : ': NO ANSWER within 30 s'),level:ok?'ok':'bad'});
  }
  const inUse = new Set(Object.values(chosen).filter(Boolean).flatMap(m => [m, tag(m)]));
  const spare = [...installed.values()].filter(m => !inUse.has(m.name));
  result.push({key:'jarvis.modelsInstalled',label:'Installed models',level:'info',
    value:[...installed.values()].map(m => m.name + ' ' + gb(m.size)).join(', ') || 'none'});
  if (spare.length) result.push({key:'jarvis.modelsSpare',label:'Installed but no job',level:'info',
    value:spare.map(m => m.name + ' ' + gb(m.size)).join(', ') + ' (bake-off candidates, or remove to free space)'});
  return result;
}

async function screen(cfg,explicit=[],manual=false,dir=hub()){
  const signal=cfg.benchmarkSignal;
  const mode=explicit[0]==='misses'?'misses':'screen';
  return routerScreen[mode](cfg,{dir,manual,explicit,tag:explicit[1],signal,
    inventory:async()=>(await (await request(cfg,'tags')).json()).models,
    infer:async(name,c)=>{
      const context={...cfg,syntheticFocus:c.focus,benchmarkThinking:false,
        benchmarkSignal:AbortSignal.any([signal,AbortSignal.timeout(manual?90000:30000)])};
      const model=await localTag(context,name);
      const result=await generate(context,model,{meta:{kind:'route'},messages:[null,{content:c.text}]});
      markUse(model);
      return result.answer;
    }});
}
async function idleScreen(cfg,dir=hub()){
  if(controller || cfg.BAKEOFF_BACKGROUND==='off' || cfg.MODEL_SCREEN==='off')return;
  controller=new AbortController();
  try{return await screen({...cfg,benchmarkSignal:controller.signal},[],false,dir);}
  finally{controller=undefined;}
}
async function run(cfg,role,explicit,judge,options) {
  if (controller) return 'A bake-off is already running.';
  controller = new AbortController();
  try {
    const context = {...cfg,benchmarkSignal:controller.signal};
    if(role==='suite'){
      if(explicit.length)return 'The combined check uses assigned models only.';
      const reports=[];
      for(const kind of ['coding','embeddings','vision','screen']){
        context.benchmarkSignal.throwIfAborted();
        try{
          const result=kind==='screen'?await screen(context,[],true,options?.dir):
            await require('./role-benchmarks').run({cfg:context,role:kind,explicit:[],
              incumbent:roles(cfg)[kind==='coding'?'agent':kind],dir:options?.dir||hub(),request,localTag,markUse});
          reports.push(kind+' · '+result);
        }catch{
          context.benchmarkSignal.throwIfAborted();
          reports.push(kind+' · unavailable, verify local weights and Ollama');
        }
      }
      return reports.join('\n\n');
    }
    if(role==='screen')return await screen(context,explicit,true,options?.dir);
    if(['vision','embeddings','coding'].includes(role))return await require('./role-benchmarks').run({
      cfg:context,role,explicit,incumbent:roles(cfg)[role==='coding'?'agent':role],
      dir:options?.dir||hub(),request,localTag,markUse});
    return role === 'memory' ? await memoryCheck(context,explicit,options) : await compare(context,role,explicit,judge,options);
  }
  finally { controller = undefined; }
}

async function memoryCheck(cfg,explicit,{dir=hub()}={}) {
  if (explicit.length !== 1) return 'Use bakeoff memory <installed-helper-tag>. This briefly loads the main brain and helper; it does not change their assigned jobs.';
  const main = tag(roles(cfg).agent), helper = tag(explicit[0]);
  const pair = [main,helper];
  if (pair.some(n=>!/^[a-z0-9][\w./:-]*$/i.test(n) || /cloud/i.test(n))) return 'Choose installed local model tags.';
  if (main === helper) return 'Choose a helper different from the main brain for a two-model memory check.';
  const installed = (await (await request(cfg,'tags')).json()).models;
  if (!pair.every(n=>installed.some(m=>tag(m.name)===n))) return 'A requested candidate is missing. Run models to see installed tags.';
  for (const name of pair) await localTag(cfg,name);
  const lines = ['Memory check: ' + main + ' + ' + helper,
    'Four short probes at 8192 context, alternating main/helper. Keep-alive requested for 5 minutes. Existing loaded models are not forcibly unloaded.'];
  let together = 0, observed = 0, completed = 0;
  for (const name of [main,helper,main,helper]) {
    cfg.benchmarkSignal.throwIfAborted();
    try {
      const reply = await (await request(cfg,'chat',{model:name,stream:false,think:false,keep_alive:'5m',
        messages:[{role:'user',content:'Reply OK.'}],options:{temperature:0,num_predict:8,num_ctx:8192}},180000)).json();
      if (!reply.message?.content?.trim()) throw Error('No answer');
      completed++; markUse(name);
      let snapshot = 'loaded memory unknown';
      try {
        const loaded = (await (await request(cfg,'ps')).json()).models;
        if (!Array.isArray(loaded)) throw Error('Missing snapshot');
        observed++;
        const both = pair.every(n=>loaded.some(m=>tag(m.name)===n));
        if (both) together++;
        const total = loaded.every(m=>Number.isFinite(m.size_vram) && m.size_vram>=0)
          ? gb(loaded.reduce((sum,m)=>sum+m.size_vram,0)) : 'unknown';
        snapshot = 'both loaded: ' + (both?'yes':'no') + '; total model VRAM: ' + total;
      } catch {}
      lines.push(name + ': answering; load time ' + (Number.isFinite(reply.load_duration) ? Math.round(reply.load_duration/1e6)+' ms' : 'unknown') + '; ' + snapshot);
    } catch {
      cfg.benchmarkSignal.throwIfAborted();
      lines.push(name + ': probe failed; comparison incomplete.');
      break;
    }
  }
  lines.push('Completed ' + completed + '/4 probes; both models observed in ' + together + '/' + observed + ' available snapshots.',
    'This is a short residency check, not a sustained-load guarantee or routing quality test. Model assignments are unchanged.');
  const report = lines.join('\n');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  fs.appendFileSync(path.join(dir,new Date().toISOString().slice(0,10)+'-memory.md'),report+'\n\n',{mode:0o600});
  return report;
}

function pairedSummary(off,low,total) {
  let gained=0, lost=0, bothPassed=0, bothMissed=0;
  const warm=[];
  for (const [example,a] of off) {
    const b=low.get(example);
    if (!b) continue;
    if (a.pass && b.pass) bothPassed++;
    else if (a.pass) lost++;
    else if (b.pass) gained++;
    else bothMissed++;
    if (a.residency==='resident' && b.residency==='resident') warm.push(b.elapsed-a.elapsed);
  }
  const count=gained+lost+bothPassed+bothMissed;
  const lines=['Paired owner cases (low vs off): '+gained+' improved, '+lost+' regressed, '+bothPassed+' both passed, '+bothMissed+' both missed, '+(total-count)+' incomplete.'];
  if (warm.length) {
    warm.sort((a,b)=>a-b);
    const middle=Math.floor(warm.length/2);
    const median=warm.length%2 ? warm[middle] : (warm[middle-1]+warm[middle])/2;
    lines.push('Median completion difference on '+warm.length+' paired resident cases (low minus off): '+Math.round(median)+' ms.');
  }
  return lines;
}

async function residencyBefore(cfg,name) {
  try {
    const ps = await (await request(cfg,'ps')).json();
    return ps.models.some(m=>tag(m.name)===name) ? 'resident' : 'cold';
  } catch { return 'unknown'; }
}

async function compare(cfg,role,explicit,judge,{file,dir=hub()}={}) {
  const thinking = role === 'thinking';
  const fresh = thinking && explicit[0] === 'fresh';
  if (thinking && explicit.length && !(fresh && explicit.length === 1)) return 'Use bakeoff thinking or bakeoff thinking fresh.';
  if (thinking) role = 'agent';
  if (!['fast','agent'].includes(role)) return 'Use bakeoff fast, agent, screen, coding, vision or embeddings with optional installed model names.';
  const incumbent = roles(cfg)[role];
  const configured = (cfg['BAKEOFF_' + role.toUpperCase() + '_MODELS'] || '').split(',').map(s=>s.trim()).filter(Boolean);
  const candidates = thinking ? [tag(incumbent)] : [...new Set([incumbent,...(explicit.length ? explicit : configured)].map(tag))];
  if (candidates.some(n=>!/^[a-z0-9][\w./:-]*$/i.test(n) || /cloud/i.test(n))) return 'Choose installed local model tags.';
  const tags = (await (await request(cfg,'tags')).json()).models;
  if (!candidates.every(n=>tags.some(m=>tag(m.name)===n))) return 'A requested candidate is missing. Run models to see installed tags.';
  let cases = casesFor(role,file);
  const ledger = path.join(dir,'thinking-seen.json');
  const caseId = e => createHash('sha256').update(String(e.meta.task || e.meta.key)).digest('hex');
  const caseLabel = e => /^T\d+$/.test(e.meta.task || '') ? e.meta.task : caseId(e).slice(0,10);
  const seen = new Set(thinking && fs.existsSync(ledger) ? JSON.parse(fs.readFileSync(ledger,'utf8')) : []);
  if (fresh && !seen.size) return 'Run bakeoff thinking on held-out owner examples first.';
  if (fresh) cases = cases.filter(e => !seen.has(caseId(e)));
  if (fresh && !cases.length) return 'No new held-out owner cases since the previous thinking comparison.';
  const profiles = Array.from({length:2}, () => 'profile-'+randomUUID().slice(0,8));
  if (!cases.length && role === 'fast') return 'No held-out owner-taught routes yet. Collect examples with training.';
  const results = [];
  const trials = thinking ? [false,'low'].map(mode=>({name:candidates[0], mode})) : candidates.map(name=>({name,mode:false}));
  for (const {name,mode} of trials) {
    const trialCfg = {...cfg, benchmarkThinking:mode};
    const row = { name:thinking ? name+' ('+(mode || 'off')+')' : name, details:[], outcomes:new Map(), passed:0, total:cases.length, errors:0, tokens:0, ns:0, first:[], peak:null, totalPeak:null, samples:0, together:0, failures:[] };
    const model = await localTag(cfg,name);
    async function sample() {
      try {
        const ps = await (await request(cfg,'ps')).json();
        const m = ps.models.find(m=>tag(m.name)===name);
        if (Number.isFinite(m?.size_vram)) row.peak = Math.max(row.peak || 0,m.size_vram);
        // Count only snapshots with this candidate present, not the previous model's residency.
        if (m) {
          row.samples++;
          if (ps.models.some(item => tag(item.name) === tag(roles(cfg).agent))) row.together++;
          if (ps.models.every(item => Number.isFinite(item.size_vram) && item.size_vram >= 0)) {
            const total = ps.models.reduce((sum,item) => sum + item.size_vram,0);
            row.totalPeak = Math.max(row.totalPeak || 0,total);
          }
        }
      } catch {}
    }
    let pending;
    const timer = setInterval(()=>{ pending ??= sample().finally(()=>{pending=null;}); },1000);
    try {
      if (thinking) {
        const before = await residencyBefore(cfg,name);
        try {
          const start = performance.now();
          const probe = await generate(trialCfg,model,{meta:{kind:'probe'},messages:[{role:'user',content:'Reply OK.'}]});
          row.details.push('startup probe '+before+', first '+Math.round(probe.first)+' ms, complete '+Math.round(performance.now()-start)+' ms');
        } catch {
          cfg.benchmarkSignal.throwIfAborted();
          row.errors++;
          row.details.push('Startup probe failed. Check whether this model accepts this thinking mode.');
        }
      }
      for (const e of cases) {
        cfg.benchmarkSignal.throwIfAborted();
        try {
          const residency = thinking ? await residencyBefore(cfg,name) : null;
          const started = performance.now();
          const gen = await generate(trialCfg,model,e);
          const elapsed = Math.round(performance.now()-started);
          row.first.push(gen.first); row.tokens += gen.tokens; row.ns += gen.ns;
          await sample();
          const reference = e.messages[2].content;
          if(e.meta.kind!=='route' && !mayLearn({text:gen.answer}))throw Error('Excluded candidate');
          let pass;
          if (e.meta.kind === 'route') {
            let actual;
            const expected=routeResult(reference);
            pass=singleRoute(gen.answer,expected);
            if(!pass){
              try {
                actual=routeResult(gen.answer);
                if(!singleRoute(gen.answer,actual))actual={...actual,issue:'unexpected steps or context'};
              } catch { actual={invalidRoute:'[masked]'};row.errors++; }
              row.failures.push({phrase:e.messages[1].content,expected,actual});
            }
          }
          else if (e.meta.kind === 'look') {
            const same=gen.answer.trim().replace(/\s+/g,' ')===reference.trim().replace(/\s+/g,' ');
            pass=same || (cfg.BAKEOFF_JUDGE_ANSWERS==='on' && isDeepStrictEqual(citations(gen.answer),citations(reference)) && await judge(e,gen.answer));
          }
          else pass = await judge(e,gen.answer);
          row.outcomes.set(e,{pass,residency,elapsed});
          if (pass) row.passed++;
          if (role==='agent') row.details.push(e.meta.kind+' '+caseLabel(e)+' '+(pass?'pass':'miss')+
            (thinking ? ' ('+residency+', first '+Math.round(gen.first)+' ms, complete '+elapsed+' ms)' : ''));
        } catch {
          row.errors++;
          if (role==='agent') row.details.push(e.meta.kind+' '+caseLabel(e)+' generation/scoring error');
          if (e.meta.kind === 'route') row.failures.push({phrase:e.messages[1].content,expected:e.messages[2].content,error:'Generation or scoring failed'});
        }
      }
      row.ownerPassed=row.passed;
      if (role === 'agent') {
        row.total += 3;
        try {
          const check = await research.run({...trialCfg,OLLAMA_AGENT_MODEL:model},async()=>{},profiles);
          row.passed += check.results.filter(r=>r.passed).length;
          row.details.push(...check.results.map(r=>r.label+' - '+r.detail));
          row.researchPassed = check.results.length===3 && check.results.every(r=>r.passed);
        } catch { row.errors++; row.details.push('Research practice incomplete'); }
      }
      cfg.benchmarkSignal.throwIfAborted();
      await sample();
      if (row.first.length || row.researchPassed) markUse(name);
    } finally { clearInterval(timer); await pending; }
    results.push(row);
  }
  const best = Math.max(...results.map(r=>r.passed));
  const after=(await (await request(cfg,'tags')).json()).models;
  const stable=candidates.every(n=>/^[a-f0-9]{64}$/.test(digestOf(tags,n)) && digestOf(tags,n)===digestOf(after,n));
  if(role==='fast')for(const row of results){
    row.regressions=cases.filter(e=>results[0].outcomes.get(e)?.pass && !row.outcomes.get(e)?.pass).length;
  }
  const decision=evidence(role,cases,results,stable);
  const pick=decision.pick;
  const comparisons=results.slice(1).map(r=>{
    let gains=0,losses=0;
    for(const [e,{pass}] of r.outcomes){
      const baseline=results[0].outcomes.get(e);
      if(baseline && baseline.pass!==pass){if(pass)gains++;else losses++;}
    }
    return r.name+' vs '+results[0].name+' · '+gains+' gains, '+losses+' regressions on paired owner cases';
  });
  const report = ['Bake-off ' + (thinking?'thinking '+(fresh?'fresh':'baseline'):role) + ' · ' + cases.length + ' owner examples',
    '| Model | Pass | Errors | tok/s | First token ms (mean) | Peak sampled model VRAM |','|---|---:|---:|---:|---:|---:|',
    ...results.map(r => '| ' + [r.name,r.passed+'/'+r.total,r.errors,r.ns?(r.tokens*1e9/r.ns).toFixed(1):'—',
      r.first.length?Math.round(r.first.reduce((a,b)=>a+b,0)/r.first.length):'—',r.peak==null?'—':gb(r.peak)].join(' | ')+' |'),
    pick?'Recommendation: '+pick:'No decisive recommendation. '+decision,
    ...comparisons,
    role==='agent' ? (cfg.BAKEOFF_JUDGE_ANSWERS==='on'?'Answers require matching citations and exact text or paid judge agreement.':'Answers require exact text after whitespace normalization. Paraphrases may score as misses.') : 'Owner phrases only. Check synthetic refusal and follow-up results separately.',
    ...results.map((r,i)=>r.name+' · owner only '+r.ownerPassed+'/'+cases.length+' · revision '+(digestOf(tags,trials[i].name)?.slice(0,12)||'unverified')),
    ...(thinking ? pairedSummary(results[0].outcomes,results[1].outcomes,cases.length) : []),
    ...results.flatMap(r=>r.details.map(d=>r.name+' '+d)),
    ...(role === 'fast' && cases.length < MIN_FAST_CASES
      ? ['Preliminary: ' + cases.length + '/' + MIN_FAST_CASES + ' held-out examples. No model recommendation from this small sample.'] : []),
    ...(role === 'fast' && cases.length >= MIN_FAST_CASES && best / cases.length < MIN_FAST_ACCURACY
      ? ['No model met the 90% routing accuracy screening floor.'] : []),
    ...(role === 'fast' ? ['Memory observations (main brain: ' + roles(cfg).agent + '):',
      ...results.map(r => r.name + ': peak total loaded model VRAM ' + (r.totalPeak == null ? 'unknown' : gb(r.totalPeak)) +
        '; ' + (r.name === tag(roles(cfg).agent) ? 'same model as main brain' : r.samples ?
          'main brain present in ' + r.together + '/' + r.samples + ' candidate snapshots' : 'residency unknown') + '.'),
      'Snapshots do not prove sustained co-residency or measure total system RAM. The benchmark does not preload the main brain.'] : []),
    ...(role === 'fast' ? ['Evaluation uses shared routing instructions, without learned phrases or conversation history.',
      'Single-step routes only. Extra actions, corrections, task references and clarification requests count as misses.',
      'Routing failures (expected versus actual):',
      ...results.flatMap(r => r.failures.map(f => r.name + ': ' + diagnostic(f)))] : [])].join('\n');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const dest=path.join(dir,new Date().toISOString().slice(0,10)+'-'+(thinking?'thinking':role)+'.md');
  fs.appendFileSync(dest,report+'\n\n',{mode:0o600});
  if(!thinking){
    const record={version:1,at:new Date().toISOString(),role,stable,incumbent:candidates[0],
      ...(role==='fast' && {routerSuite:routerScreen.suite}),
      sample:createHash('sha256').update(JSON.stringify(cases.map(e=>e.messages))).digest('hex'),
      recommendation:pick||null,reason:pick?null:decision,judgeAnswers:cfg.BAKEOFF_JUDGE_ANSWERS==='on',
      scores:results.map(r=>({name:r.name,digest:digestOf(tags,r.name),ownerPassed:r.ownerPassed,ownerTotal:cases.length,
        regressions:r.regressions,researchPassed:r.researchPassed,errors:r.errors,peakModelBytes:r.peak,peakLoadedBytes:r.totalPeak}))};
    const ledgerFile=path.join(dir,'model-evidence.jsonl');
    // Separate the next complete record from a partial line after an interrupted write.
    const fd=fs.openSync(ledgerFile,'a+',0o600);
    try{
      const size=fs.fstatSync(fd).size, tail=Buffer.alloc(1);
      if(size)fs.readSync(fd,tail,0,1,size-1);
      fs.writeFileSync(fd,(size && tail[0]!==10?'\n':'')+JSON.stringify(record)+'\n');
    }finally{fs.closeSync(fd);}
  }
  if (thinking && results.every(r=>!r.errors)) {
    for (const e of cases) seen.add(caseId(e));
    fs.writeFileSync(ledger+'.tmp',JSON.stringify([...seen]),{mode:0o600});
    fs.renameSync(ledger+'.tmp',ledger);
  }
  if (role === 'agent' && candidates.length > 1 && results.every(r=>!r.errors) && cfg.BAKEOFF_BACKGROUND !== 'off') {
    try { fs.writeFileSync(path.join(dir,'practice-start'),new Date().toISOString(),{flag:'wx',mode:0o600}); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  return report;
}

function practiceStart(dir, now = Date.now()) {
  try {
    const raw = fs.readFileSync(path.join(dir,'practice-start'),'utf8').trim();
    const time = Date.parse(raw);
    if (!Number.isFinite(time) || time > now) return NaN;
    const iso = new Date(time).toISOString();
    return raw === iso || raw === iso.slice(0,10) ? time : NaN;
  } catch (e) { return e.code === 'ENOENT' ? null : NaN; }
}

function practiceSummary(dir = hub(), since = Date.now()-86400000) {
  const file = path.join(dir,'practice.jsonl');
  let history;
  try { history = fs.readFileSync(file,'utf8'); }
  catch (e) { return e.code === 'ENOENT' ? '' : 'Local practice history unavailable.'; }
  const groups = new Map();
  let skipped = 0;
  for (const line of history.split('\n').filter(Boolean)) {
    let entry;
    try { entry = JSON.parse(line); } catch { skipped++; continue; }
    const at = Date.parse(entry?.at);
    if (!Number.isFinite(at) || at > Date.now() || ![true,false,null].includes(entry?.passed) ||
        typeof entry.repo !== 'string' || !/^[\w.-]{1,100}$/.test(entry.repo) ||
        typeof entry.model !== 'string' || !/^[\w./:-]{1,150}$/.test(entry.model)) {
      skipped++; continue;
    }
    if (at < since) continue;
    const key = entry.repo + ' (' + entry.model + ')';
    const counts = groups.get(key) || {passed:0, total:0, errors:0};
    counts.total++;
    if (entry.passed === true) counts.passed++;
    if (entry.passed == null) counts.errors++;
    groups.set(key, counts);
  }
  const lines = [...groups].map(([key,c]) => key + ': '+c.passed+'/'+c.total+' matched the approved plan; '+c.errors+' incomplete');
  if (skipped) lines.push('Skipped invalid history records: '+skipped);
  return lines.length ? 'Local practice, last 24 hours\n' + lines.join('\n') : '';
}

async function practice(cfg,tasks,judge,dir=hub()) {
  if (controller || cfg.BAKEOFF_BACKGROUND === 'off') return;
  const since = practiceStart(dir);
  if (!Number.isFinite(since)) return;
  const claimDir = path.join(dir,'practice');
  for (const task of tasks) {
    if (!task || task.dismissed || task.cancelRequested || task.autopilot ||
        ['superseded','discarded','failed','cancelled','interrupted','rejected'].includes(task.status) ||
        Date.parse(task.created) <= since || Date.parse(task.created) > Date.now() || !Number.isFinite(Date.parse(task.created)) ||
        !task.approved || !/^T\d+$/.test(task.id) || !['claude','codex'].includes(task.agent) ||
        task.profile !== 'owner' || task.kind === 'look' || !task.plan || !task.request) continue;
    const e = {meta:{key:task.id,repo:task.repo,profile:task.profile,training:task.training,kind:'plan',verdict:'approved'},
      messages:[{role:'system',content:'Write a read-only plan with files, steps, checks and risks.'},
        {role:'user',content:task.request},{role:'assistant',content:task.plan}]};
    if (!eligible(e)) continue;
    fs.mkdirSync(claimDir,{recursive:true,mode:0o700});
    const file = path.join(claimDir,task.id+'.json');
    try { fs.writeFileSync(file,'{"status":"started"}',{flag:'wx',mode:0o600}); }
    catch (error) { if (error.code === 'EEXIST') continue; throw error; }
    controller = new AbortController();
    const model = roles(cfg).agent;
    let passed = null, answer;
    try {
      if (/cloud/i.test(model)) throw Error();
      const context = {...cfg,benchmarkSignal:controller.signal};
      const gen = await generate(context,await localTag(context,tag(model)),e);
      controller.signal.throwIfAborted();
      if (!mayLearn({text:gen.answer})) throw Error();
      answer = gen.answer;
      passed = await judge(e,answer);
    } catch {} finally { controller=undefined; }
    const entry = {task:task.id,repo:task.repo,model,passed,at:new Date().toISOString()};
    fs.writeFileSync(file+'.tmp',JSON.stringify({...entry,localPlan:answer}),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
    fs.appendFileSync(path.join(dir,'practice.jsonl'),JSON.stringify(entry)+'\n',{mode:0o600});
    return true; // At most one new task per idle check.
  }
}

module.exports = { modelReview, evidence, idleScreen, readiness, practice, practiceSummary, run, stop, inventory, health, eligible, heldOut, casesFor, localTag, markUse };

const feedback = require('./feedback');
function routeSummary(cfg,phrases,dir=hub()) {
  const checks=require('./command-benchmark').summary(require('./tasks'))+'\n';
  if (cfg.BAKEOFF_BACKGROUND === 'off') return checks+'Background practice disabled.';
  try {
    const model = tag(roles(cfg).fast);
    return checks+model+' · '+feedback.report(dir,feedback.candidates(phrases,model,heldOut))+
      ' Active corrections: '+phrases.filter(p=>p.source==='correction').length+'.';
  } catch { return checks+'Router practice history unavailable.'; }
}
async function practiceRoutes(cfg,phrases,dir=hub()) {
  if (controller || cfg.BAKEOFF_BACKGROUND === 'off') return;
  const model = tag(roles(cfg).fast);
  const started=fs.existsSync(dir) && fs.readdirSync(dir).some(f=>/^\d{4}-\d\d-\d\d-fast\.md$/.test(f));
  const pool = feedback.candidates(started?phrases:phrases.filter(p=>p?.source==='verified'&&p.profile==='owner'),model,heldOut);
  if (!pool.size) return;
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  await feedback.drill(dir,pool,async p=>{
    controller = new AbortController();
    try {
      const context = {...cfg,benchmarkSignal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])};
      const gen = await generate(context,await localTag(context,model),{meta:p.meta,messages:[null,{content:p.text}]});
      return singleRoute(gen.answer,p.route);
    } finally { controller=undefined; }
  });
}
function missedRoutes(cfg,phrases,dir=hub()){
  if(cfg.BAKEOFF_BACKGROUND==='off')return new Set();
  const verified=phrases.filter(p=>p.source==='verified'&&p.profile==='owner');
  if(!verified.length)return new Set();
  try{return feedback.missed(dir,feedback.candidates(verified,tag(roles(cfg).fast),heldOut));}
  catch{return new Set();}
}
Object.assign(module.exports,{practiceRoutes,routeSummary,practiceStart,missedRoutes});
