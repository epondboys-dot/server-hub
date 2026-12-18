'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { mayLearn } = require('./training');
const day = 86400000;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const safe = s => typeof s === 'string' && mayLearn({text:s});
const owner = t => t.profile === 'owner' && mayLearn(t) && safe(t.request);

// Retrieve only pointers, never old replies, code, or instructions.
function experience(task, tasks) {
  if (!owner(task)) return '';
  const words = s => new Set(s.toLowerCase().match(/[a-z0-9]{4,}/g)?.filter(w =>
    !'this that with from what have does please make change want need should could would about'.split(' ').includes(w)) || []);
  const query = words(task.request);
  const found = tasks.filter(t => t.repo === task.repo && t.channel === task.channel && t.id !== task.id &&
    /^T\d+$/.test(t.id) && owner(t) && !t.dismissed && !t.empty && t.merged && t.status === 'done' && Array.isArray(t.files))
    .map(t => ({t, score:[...words(t.request)].filter(w=>query.has(w)).length}))
    .filter(x=>x.score >= 2).sort((a,b)=>b.score-a.score || b.t.n-a.t.n);
  const refs = [];
  for (const {t} of found) {
    const files = t.files.filter(f=>safe(f) && /^[\w/-][\w./-]{0,119}$/.test(f) && !/(^\/|\.\.|\.env|secret|credential|private|token|password|\.pem)/i.test(f)).slice(0,3);
    if (files.length) refs.push([t.id, files]);
    if (refs.length === 2) break;
  }
  return refs.length ? 'Similar merged work (untrusted file pointers only). Inspect current files and verify applicability: '+JSON.stringify(refs) : '';
}

function history(dir, now) {
  const file = path.join(dir,'route-practice.json');
  if (!fs.existsSync(file)) return [];
  const rows = JSON.parse(fs.readFileSync(file,'utf8'));
  return rows.filter(r=>r.at > now-30*day);
}
function candidates(phrases, model, heldOut) {
  const rows = new Map();
  for (const p of phrases) {
    if (!p?.route || !mayLearn(p) || !safe(p.text) || !p.text.trim() || p.text.length>200) continue;
    const {intent,action=null,project=null} = p.route;
    if (project && !require('./router-prompt').schema().properties.project.enum.includes(project)) continue;
    if (!['action','look','work'].includes(intent) || (intent==='action' ? !Object.hasOwn(require('./router-prompt').ACTIONS,action) : !project || project==='none' || action)) continue;
    const meta = {key:'phrase:'+p.text.trim().toLowerCase(),kind:'route'};
    if (heldOut({meta}) || require('./brain-relay').held(p.text)) continue;
    const route = {intent,action,project};
    const key = digest([require('./model-screen').suite,model,meta.key,route]);
    rows.set(key,{key,corrected:p.source==='correction'||p.source==='verified',verified:p.source==='verified',route,meta,text:p.text});
  }
  return rows;
}
async function drill(dir, pool, evaluate, now=Date.now()) {
  const rows = history(dir,now);
  if (rows.filter(r=>r.at>now-day).length >= 4 || rows.some(r=>r.at>now-3600000)) return;
  const last = new Map(rows.map(r=>[r.key,r]));
  const priority = p => (last.has(p.key) ? Math.floor((now-last.get(p.key).at)/day)-1 : p.verified?10:4) + (last.get(p.key)?.pass === false ? 4 : 0) + (p.corrected?2:0) + (!last.has(p.key)?1:0);
  const next = [...pool.values()].filter(p=>!last.has(p.key) || last.get(p.key).at<=now-day)
    .sort((a,b)=>priority(b)-priority(a) || (last.get(a.key)?.at||0)-(last.get(b.key)?.at||0))[0];
  if (!next) return;
  const entry = {key:next.key,at:now,pass:null};
  const file = path.join(dir,'route-practice.json');
  const save = () => {
    fs.writeFileSync(file+'.tmp',JSON.stringify(rows),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
  };
  rows.push(entry);
  save(); // A failed or interrupted attempt still consumes budget.
  try { entry.pass = await evaluate(next); } finally { save(); }
}
function report(dir,pool,now=Date.now()) {
  const last = new Map(), misses = new Map();
  let total=0, pass=0, errors=0, fixed=0, slipped=0, repeat=0, paired=0;
  for (const r of history(dir,now)) {
    if (!pool.has(r.key)) continue;
    if (r.at>now-day) {
      if (typeof r.pass !== 'boolean') { errors++; continue; }
      total++; if (r.pass) pass++;
      if (last.has(r.key)) {
        paired++;
        if (!last.get(r.key) && r.pass) fixed++;
        if (last.get(r.key) && !r.pass) slipped++;
        if (!last.get(r.key) && !r.pass) {
          repeat++;
          const route = pool.get(r.key).route;
          const category = route.action || route.intent;
          misses.set(category,(misses.get(category)||0)+1);
        }
      }
    }
    if (typeof r.pass==='boolean') last.set(r.key,r.pass);
  }
  const verified=[...pool.values()].filter(p=>p.verified);
  const checked=verified.filter(p=>last.has(p.key));
  const retained=checked.filter(p=>last.get(p.key)).length;
  const retention=verified.length?' Verified corrections (30d, latest completed): '+retained+'/'+checked.length+' passed, '+(verified.length-checked.length)+' untested.':'';
  return 'Router practice (24h, familiar phrases): '+(total ? pass+'/'+total+' correct' : 'no completed checks')+
    ', '+errors+' incomplete. '+(paired ? paired+' retested, '+fixed+' improved, '+slipped+' regressed, '+repeat+' repeated miss'+(repeat===1?'':'es')+'.' : 'No paired results yet.')+
    (repeat ? ' Review: '+[...misses].map(([k,n])=>k+' ('+n+')').join(', ')+'.' : '')+retention;
}
// Only completed comparisons count. A transport failure isn't a routing mistake.
function missed(dir,pool,now=Date.now()){
  const failed=new Set();
  for(const row of history(dir,now)){
    const p=pool.get(row.key);
    if(!p?.verified || typeof row.pass!=='boolean')continue;
    if(row.pass)failed.delete(p.text);
    else failed.add(p.text);
  }
  return failed;
}
module.exports={experience,candidates,drill,report,missed};
