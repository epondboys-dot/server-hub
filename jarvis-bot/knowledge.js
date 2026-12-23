'use strict';
// Jarvis's own knowledge base: everything the hub has learned about its projects, kept on this Mac only.
//  - learn(): nightly and on request. Reads each read-only clone in ~/projects (docs, rules, build
//    status, handoffs, recent commits), Jarvis's finished tasks and briefings; splits them into passages; embeds new
//    passages with the local nomic-embed-text model; and writes a "skill card" per project with the local model
//    (what it is, how to run and test it, its rules, where it stands, what changed). Nothing leaves this machine.
//  - search(q) / answer(q): finds the closest passages and answers from them with sources, for Discord `ask` and chat.
// Read-only toward the projects: it never edits, commits or pushes. Secrets are never read or stored: env/key files
// are skipped and anything that looks like a token is masked before storage.
// CLI:  node knowledge.js learn [--cards] | ask "<question>" | stats
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');

const HOME = os.homedir();
const PROJECTS = process.env.KB_PROJECTS || path.join(HOME, 'projects');
const KB_DIR = process.env.KB_DIR || path.join(HOME, 'hub', 'knowledge');
const TASKS_FILE = path.join(HOME, 'hub', 'tasks', 'tasks.json');
const BRIEFINGS = path.join(HOME, 'hub', 'briefings');
const LESSONS = path.join(HOME, 'hub', 'lessons'); // notes Jarvis keeps for good, e.g. the lessons from archived tasks
let OLLAMA = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const legacyModel='nomic-embed-text';
let EMBED_MODEL = process.env.KB_EMBED_MODEL || legacyModel;
let CHAT_MODEL = process.env.OLLAMA_AGENT_MODEL || process.env.OLLAMA_MODEL || 'qwen3:30b';
const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'venv', 'dist', 'build', '__pycache__', '.next', 'coverage', 'vendor', 'Binaries', 'Intermediate', 'Saved', 'DerivedDataCache', 'qa', 'runtime', '.pytest_cache', '.mypy_cache']);
const TEXT_EXT = new Set(['.md', '.txt']);
const KEY_FILES = /^(AGENTS|CLAUDE|README|HANDOFF|BUILD_PLAN|PROJECT_BRIEF|CODEX_NEXT|OWNER_DECISIONS)\b/i;
const SECRET_FILE = /(^\.env|\.env$|secret|credential|\.key$|\.pem$|config\.env|token)/i;
const MAX_FILE = 200 * 1024, CHUNK = 1400, OVERLAP = 200;

if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(OLLAMA)) throw new Error('OLLAMA_URL must point at this machine');
fs.mkdirSync(path.join(KB_DIR, 'skills'), { recursive: true });

// Mask anything that looks like a credential before it is stored or shown.
const mask = s => String(s)
  .replace(/\b(sk|pk|rk|ghp|gho|github_pat|xox[abp]|AIza)[-_A-Za-z0-9]{16,}/g, '[masked]')
  .replace(/\b[MN][A-Za-z\d]{23,}\.[\w-]{6}\.[\w-]{27,}\b/g, '[masked]')
  .replace(/\b(eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})\b/g, '[masked]')
  .replace(/((?:api[_-]?key|token|secret|password)\s*[=:]\s*)\S{8,}/gi, '$1[masked]');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function db() {
  const d = new DatabaseSync(path.join(KB_DIR, 'kb.sqlite'));
  d.exec('PRAGMA busy_timeout = 60000; PRAGMA journal_mode = WAL;'); // nightly run and a Discord `learn` may overlap
  d.exec(`CREATE TABLE IF NOT EXISTS chunks (hash TEXT PRIMARY KEY, project TEXT, source TEXT, heading TEXT, text TEXT, embedding BLOB, seen TEXT);
          CREATE INDEX IF NOT EXISTS chunks_project ON chunks(project);
          CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);`);
  return d;
}

async function ollama(route, body, timeoutMs = 600000, stop) {
  const timer=AbortSignal.timeout(timeoutMs);
  const res = await fetch(OLLAMA + route, { method: 'POST', redirect:'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop?AbortSignal.any([timer,stop]):timer });
  if (!res.ok) throw new Error(`Ollama ${route} answered HTTP ${res.status}`);
  return res.json();
}
async function checkWeights(model,stop) {
  if(!/^[\w./:-]+$/.test(model) || /cloud/i.test(model))throw Error('Knowledge requires installed local weights.');
  const info=await ollama('/api/show',{model},10000,stop);
  if(!info.details?.family || info.remote_model || info.remote_host)throw Error('Knowledge requires installed local weights.');
}
async function embed(texts,stop,model=EMBED_MODEL) {
  const out = [];
  for (let i = 0; i < texts.length; i += 16) {
    const input = texts.slice(i, i + 16).map(t => t.slice(0, 6000));
    const j = await ollama('/api/embed', { model, input },undefined,stop);
    if (!Array.isArray(j.embeddings) || j.embeddings.length !== input.length ||
        j.embeddings.some(v => !Array.isArray(v) || !v.length || !v.every(x=>Number.isFinite(x) && Number.isFinite(Math.fround(x))) || !v.some(x=>Math.fround(x)!==0))) {
      throw new Error('Ollama returned incomplete search vectors. Try learning again.');
    }
    out.push(...j.embeddings);
  }
  return out;
}
async function generate(prompt, numCtx = 16384, fromAsk = false) {
  await checkWeights(CHAT_MODEL);
  const j = await ollama('/api/chat', { model: CHAT_MODEL, stream: false, think: false, options: { num_ctx: numCtx, temperature: 0.2 },
    messages: [{ role: 'system', content: 'You write short, accurate notes for a private engineering knowledge base. Use only the material given. Say "not in the material" rather than guess. Never include secrets.' }, { role: 'user', content: prompt }] });
  if (fromAsk && j.message?.content) observedModel = j.model || null;
  let a = String(j.message?.content || ''); const c = a.lastIndexOf('</think>'); if (c !== -1) a = a.slice(c + 8);
  return a.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
}

// ---------- collecting material ----------
function walk(dir, rel = '', out = []) {
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.github') continue;
    const p = path.join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, r, out); continue; }
    if (!e.isFile() || SECRET_FILE.test(e.name)) continue;
    const ext = path.extname(e.name).toLowerCase();
    if (TEXT_EXT.has(ext) || e.name === 'package.json' || e.name === 'pyproject.toml' || e.name === 'requirements.txt') out.push({ abs: p, rel: r });
  }
  return out;
}
function splitPassages(text) {
  // split on markdown headings first, then by size with a little overlap
  const parts = [], lines = text.split('\n'); let heading = '', buf = [];
  const flush = () => { const t = buf.join('\n').trim(); if (t) parts.push({ heading, text: t }); buf = []; };
  for (const line of lines) { if (/^#{1,4}\s/.test(line)) { flush(); heading = line.replace(/^#+\s*/, '').slice(0, 120); } buf.push(line); }
  flush();
  const out = [];
  for (const p of parts) for (let i = 0; i < p.text.length; i += CHUNK - OVERLAP) { out.push({ heading: p.heading, text: p.text.slice(i, i + CHUNK) }); if (i + CHUNK >= p.text.length) break; }
  return out;
}
function git(repo, args) { try { return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } }

function projectMaterial(name, repo) {
  const items = [];
  for (const f of walk(repo)) {
    let st; try { st = fs.statSync(f.abs); } catch { continue; }
    if (st.size > MAX_FILE) continue;
    let text; try { text = fs.readFileSync(f.abs, 'utf8'); } catch { continue; }
    if (f.rel === 'package.json' || f.rel.endsWith('/package.json')) { try { const j = JSON.parse(text); text = `package ${j.name} ${j.version}\nscripts:\n` + Object.entries(j.scripts || {}).map(([k, v]) => `- ${k}: ${v}`).join('\n'); } catch {} }
    items.push({ source: f.rel, text: mask(text), key: KEY_FILES.test(path.basename(f.rel)) || /BUILD_STATUS_|handoff/i.test(f.rel) });
  }
  const log = git(repo, ['log', '-60', '--date=short', '--format=%ad %h %s']);
  if (log) items.push({ source: 'git log (latest 60 commits)', text: mask(log), key: true });
  return items;
}
function readTaskState() {
  try { return JSON.parse(fs.readFileSync(TASKS_FILE, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}
const {mayLearn} = require('./training');
function currentTask(t) {
  if(!mayLearn(t) || t.dismissed || t.cancelRequested ||
    ['superseded','discarded','cancelled','rejected'].includes(t.status))return false;
  if(t.kind==='look' || t.status==='answered')
    return t.kind==='look' && t.status==='answered' && typeof t.plan==='string' && t.acceptedLook===sha(t.plan);
  return true;
}
function taskMaterial(st) {
  const all=Object.values(st.tasks || {});
  const rows=all.filter(currentTask).filter(t => t.plan || t.summary || t.result || t.error);
  // Keep only the latest accepted version per exact question and conversation.
  const latest=new Map();
  for(const t of all)if(t?.kind==='look' && t.request && /^T\d+$/.test(t.id) && Object.hasOwn(t,'acceptedLook') && mayLearn(t)){
    const key=JSON.stringify([t.channel,t.repo,String(t.request).trim()]);
    if(!latest.has(key) || Number(t.id.slice(1))>Number(latest.get(key).id.slice(1)))latest.set(key,t);
  }
  const selected=new Set(latest.values());
  return rows.filter(t=>t.kind!=='look'||!t.request||selected.has(t)).map(t => {
    const stopped=['failed','interrupted'].includes(t.status);
    const sections = [
      t.kind==='look'?'Owner-accepted answer. Recheck current files.':
        t.merged || t.mergedOutside?'Merged work. Verify current behavior.':'Historical task only. Do not assume implementation.',
      `Request: ${String(t.request || '').slice(0, 1500)}`,
      `Agent: ${t.doneBy || t.agent || ''}`,
      howItWent(t),
      stopped && 'Stopped task. Inspect the task record before retrying.',
      stopped && t.error && 'Recorded error:\n'+String(t.error).slice(0,1500),
      !stopped && (t.summary || t.result) && `Agent-reported outcome:\n${String(t.summary || t.result).slice(0, 5000)}`,
      !stopped && t.plan && `${t.status === 'answered' ? 'Agent answer' : 'Plan'}:\n${t.plan}`,
    ];
    return { project: t.repo || 'hub', source: `Jarvis task ${t.id} (${t.status})`, text: mask(sections.filter(Boolean).join('\n')).slice(0, 12000) };
  }).filter(doc=>mayLearn({repo:doc.project,text:doc.text}));
}
// How a task went, not just what it said (owner, Dec 2: the local model should learn "what they do and how they do it").
function howItWent(t) {
  const outcome = t.mergedOutside || t.merged ? 'merged into main by the owner' : t.dismissed ? 'dismissed by the owner'
    : t.status === 'discarded' ? 'discarded by the owner' : t.empty ? 'finished but changed nothing' : t.pushed ? 'pushed, not merged yet'
    : t.status === 'failed' ? 'failed' : t.status;
  const bits = [
    `Kind: ${t.kind || 'plan'} on ${t.machine || 'jarvis'}`,
    (t.model || t.tier) && `Model: ${t.model || 'default'}${t.tier ? ` (${t.tier} tier)` : ''}${t.ownChoice ? ', chosen by the owner' : ''}`,
    t.modelRejected && `The owner's model "${t.modelRejected}" was not accepted; ran on the default`,
    (t.switches || []).length && `Agent switches: ${t.switches.map(x => `${x.from} -> ${x.to} (${x.why})`).join('; ')}`,
    (t.files || []).length && `Files changed: ${t.files.slice(0, 25).join(', ')}${t.files.length > 25 ? ` and ${t.files.length - 25} more` : ''}`,
    `Outcome: ${outcome}`,
  ];
  return `How it went:\n${bits.filter(Boolean).map(b => `- ${b}`).join('\n')}`;
}

// How the owner talks to Jarvis: phrases he taught and corrections he made (router fixes). The brain learns from these.
function phraseMaterial() {
  let list; try { list = JSON.parse(fs.readFileSync(path.join(HOME, 'hub', 'phrases.json'), 'utf8')); } catch { return []; }
  if (!Array.isArray(list) || !list.length) return [];
  const lines = list.filter(mayLearn).map(p => `- "${String(p.text || '').slice(0, 200)}" means ${p.route && p.route.intent}${p.route && p.route.action ? ` / ${p.route.action}` : ''}${p.route && p.route.project ? ` on ${p.route.project}` : ''}`);
  return [{ project: 'server-hub', source: 'owner phrases and corrections (phrases.json)', text: mask(`How the owner phrases requests to Jarvis (taught or corrected by him):\n${lines.join('\n')}`).slice(0, 12000) }];
}

// Per-agent record from the usage log: runs, time, kinds, projects (last 30 days).
function usageMaterial(tasks) {
  let rows = [];
  try { rows = fs.readFileSync(path.join(HOME, 'hub', 'usage.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
  const since = Date.now() - 30 * 864e5; rows = rows.filter(r => Date.parse(r.at) >= since && mayLearn(r) && (!tasks[r.id] || currentTask(tasks[r.id])));
  if (!rows.length) return [];
  const by = {};
  for (const r of rows) {
    const k = `${r.agent} · ${r.model || 'default'} · ${r.kind} · ${r.repo || 'hub'} · ${r.machine || 'jarvis'}`;
    const g = by[k] = by[k] || { n: 0, ms: 0, tok: 0 };
    g.n++; g.ms += r.ms || 0; g.tok += r.tokens ? (r.tokens.in || 0) + (r.tokens.out || 0) : 0;
  }
  const lines = Object.entries(by).sort((a, b) => b[1].n - a[1].n).map(([k, g]) => `- ${k}: ${g.n} run(s), about ${Math.round(g.ms / g.n / 60000)} min each${g.tok ? `, ${Math.round(g.tok / 1000)}k tokens` : ''}`);
  return [{ project: 'server-hub', source: 'agent usage, last 30 days (usage.jsonl)', text: `Agent runs (agent · model · kind · project · machine):\n${lines.join('\n')}` }];
}

// Lessons notes (Dec 17: written by `tasks reset` before the task records are archived and later deleted).
function lessonsMaterial() {
  let files = []; try { files = fs.readdirSync(LESSONS).filter(f => f.endsWith('.md')).sort(); } catch { return []; }
  return files.flatMap(f => { try { return [{ project: 'server-hub', source: 'lessons/' + f, text: mask(fs.readFileSync(path.join(LESSONS, f), 'utf8')).slice(0, 20000) }]; } catch { return []; } });
}
function briefingMaterial() {
  try { const f = path.join(BRIEFINGS, 'latest.md'); return [{ project: 'hub', source: 'latest daily briefing', text: mask(fs.readFileSync(f, 'utf8')).slice(0, 20000) }]; } catch { return []; }
}

function reviewerFeedback() {
  let records;
  try { records = JSON.parse(fs.readFileSync(path.join(HOME, 'hub/reviewer/feedback.json'), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return records.map(({ review, rating, note, ratedAt }) => ({
    project: 'server-hub',
    source: `Owner review of ${review.id} at ${review.head} (run ${review.runId})`,
    ratedAt: Date.parse(ratedAt) || 0,
    ownerNote: mask(`${rating}: ${note}`),
    text: mask(`Owner rating: ${rating}\nOwner's verification: ${note}\nLocal reviewer (${review.model}) originally said ${review.result.verdict}: ${review.result.reason}`),
  }));
}

let background, recovery='';
function recoveryStatus(){return recovery;}
function stopReindex(){ background?.abort(); }
// At startup, wait until the bot has been up past the updater's 45 s stay-up check before any index work.
const STARTUP_SETTLE_MS=120000;
async function reindex({startup=false,wait=require('node:timers/promises').setTimeout,idle=()=>true,settle=STARTUP_SETTLE_MS}={}){
  if(background)return {busy:true};
  background=new AbortController();
  const stop=background.signal;
  try{
    const delays=startup?[60000,300000,900000]:[];
    if(startup){
      recovery='waiting '+settle/60000+'m after startup';
      await wait(settle,undefined,{signal:stop,ref:false});
    }
    for(let i=0;;i++){
      stop.throwIfAborted();
      recovery='checking published model';
      const result=(startup||i) && !idle()?{busy:true}:await learn({cards:false,reindexOnly:true,stop});
      stop.throwIfAborted();
      if(!result.busy || i>=delays.length){
        recovery=result.busy?'busy, deferred to next learning run':'';
        return result;
      }
      recovery='busy, retry '+(i+1)+'/'+delays.length+' in '+delays[i]/60000+'m';
      await wait(delays[i],undefined,{signal:stop,ref:false});
    }
  }catch(error){
    recovery=stop.aborted?'':'stopped, check learn status';
    throw error;
  }
  finally{background=undefined;}
}
// ---------- learning ----------
async function learn({ cards = true, log = console.log, reindexOnly=false, stop } = {}) {
  // A separate SQLite file arbitrates between the Discord process and the nightly CLI.
  // Its OS lock releases on exit, and readers of the actual index remain independent.
  const lock = new DatabaseSync(path.join(KB_DIR, 'learn-lock.sqlite'));
  try {
    try { lock.exec('PRAGMA busy_timeout = 0; BEGIN IMMEDIATE'); }
    catch (e) { if (e.errcode === 5) return { busy: true }; throw e; }
    const d = db();
    let phase = 'Opening the project index';
    const progress = (detail, state = 'working') => {
      phase = detail;
      try {
        d.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('learnProgress',
          JSON.stringify({ at: new Date().toISOString(), state, phase }));
      } catch (e) { console.error('learn progress:', e.message); }
    };
    try {
      const model=EMBED_MODEL;
      const stored=d.prepare("SELECT value FROM meta WHERE key='embedModel'").get()?.value;
      const rebuild=stored!==model;
      if(reindexOnly && (!rebuild || !d.prepare('SELECT 1 FROM chunks LIMIT 1').get()))return {unchanged:true};
      progress(phase);
      await checkWeights(model,stop);
      const result = reindexOnly ? await migrate(d,model,progress,stop) :
        await refreshIndex(d, cards, log, progress,model,rebuild);
      progress(`${result.projects} projects, ${result.passages} passages, ${result.embedded} newly indexed`, 'complete');
      return result;
    } catch (e) {
      progress(phase, 'failed');
      throw e;
    }
    finally { d.close(); }
  } finally { lock.close(); }
}

function validateWidth(vector,width) {
  if(width && vector.length!==width)throw Error('Embedding dimensions changed. The previous index is preserved.');
  return vector.length;
}
function publishModel(d,model,width) {
  if(model!==EMBED_MODEL)throw Error('Embedding configuration changed during refresh.');
  const set=d.prepare('INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)');
  set.run('embedModel',model);
  set.run('embedWidth',String(width));
}

// Only replace vectors. Do not collect examples, rewrite cards, or change source freshness.
async function migrate(d,model,progress,stop) {
  d.exec('CREATE TEMP TABLE vectors(hash TEXT PRIMARY KEY, embedding BLOB NOT NULL)');
  const insert=d.prepare('INSERT INTO vectors VALUES (?,?)');
  const batch=d.prepare('SELECT hash, project, source, heading, text FROM chunks WHERE hash>? ORDER BY hash LIMIT 64');
  const {total,projects}=d.prepare('SELECT count(*) total, count(DISTINCT project) projects FROM chunks').get();
  let cursor='',embedded=0,width=0;
  for(;;){
    const rows=batch.all(cursor);
    if(!rows.length)break;
    progress('Rebuilding search vectors · '+embedded+' of '+total);
    const vectors=await embed(rows.map(b=>b.project+' · '+b.source+' · '+b.heading+'\n'+b.text),stop,model);
    rows.forEach((b,i)=>{
      width=validateWidth(vectors[i],width);
      insert.run(b.hash,Buffer.from(new Float32Array(vectors[i]).buffer));
    });
    cursor=rows.at(-1).hash;
    embedded+=rows.length;
  }
  stop?.throwIfAborted();
  if(!width || embedded!==total)throw Error('Incomplete index rebuild.');
  d.exec('BEGIN IMMEDIATE');
  try {
    d.exec('UPDATE chunks SET embedding=(SELECT embedding FROM vectors WHERE vectors.hash=chunks.hash)');
    publishModel(d,model,width);
    d.exec('COMMIT');
  } catch(e){if(d.isTransaction)d.exec('ROLLBACK');throw e;}
  return {projects,passages:total,embedded};
}

async function refreshIndex(d, cards, log, progress,model,rebuild) {
  // Training examples for the local model (owner, Dec 2). Separate file; a failure here never stops learning.
  try { const tr = require('./training').collect(); log(`training examples: ${tr.total} (${tr.good} approved or merged)`); }
  catch (e) { log(`training examples not updated: ${e.message}`); }
  const now = new Date().toISOString(), seen = new Set();
  const repos = fs.existsSync(PROJECTS) ? fs.readdirSync(PROJECTS).filter(n => fs.existsSync(path.join(PROJECTS, n, '.git'))) : [];
  const taskState = readTaskState();
  const taskDocs = taskMaterial(taskState);
  const feedback = reviewerFeedback();
  for (const [id, r] of Object.entries(taskState.specialistRatings || {})) {
    // Owner corrections already have secrets redacted. Retain their safe
    // context in local search without passing them to training collection.
    if(!mayLearn(r) || require('./training').restrictedProject(r.note))continue;
    const ownerNote = mask(`Owner marked the earlier answer ${r.rating}. Owner's verification: ${r.note}`);
    feedback.push({ project: r.repo, source: `Owner review of specialist ${r.specialist} (answer ${id})`,
      ratedAt: Date.parse(r.ratedAt) || 0, ownerNote, text: ownerNote });
  }
  const talk = phraseMaterial(), usage = usageMaterial(taskState.tasks || {});
  const stagedCards=new Map();
  const docs = [...feedback, ...taskDocs, ...briefingMaterial(), ...talk, ...usage, ...modelsMaterial(), ...lessonsMaterial()];
  for (const name of repos) {
    progress(`Reading project ${name}`);
    const projectDocs = projectMaterial(name, path.join(PROJECTS, name));
    for (const m of projectDocs) docs.push({ project: name, ...m });
    if (name===PLAYBOOK) continue;
    const key = projectDocs.filter(m => m.key);
    const material = key.map(m => `--- ${m.source} ---\n${m.text.slice(0, 6000)}`).join('\n\n').slice(0, 40000);
    const tasks = taskDocs.filter(t => t.project === name).slice(-5).map(t => `--- ${t.source} ---\n${t.text.slice(0, 2000)}`).join('\n\n');
    const reviews = feedback.filter(r => r.project === name).sort((a, b) => a.ratedAt - b.ratedAt).slice(-5)
      .map(r => `--- ${r.source} ---\n${r.ownerNote}`).join('\n\n');
    const verified = reviews ? `\n\nOwner-checked reviews (use the owner's verification when it corrects an earlier agent report):\n${reviews}` : '';
    const fp = sha(JSON.stringify(['project-v2',material,tasks,verified]));
    if (reuseCard(d,stagedCards,name,fp) || !cards) continue;
    log(`writing skill card for ${name}`);
    progress(`Writing the ${name} skill card with Ollama`);
    const card = await generate(`Write the skill card for the project "${name}" from the material below. Markdown, under 450 words, with these headings:
## What it is
## How to run and test it (exact commands from the material)
## Rules the agents must follow
## Where it stands now (latest version, open work, blockers)
## Recent changes (last 2 weeks of commits, plain words)
## Gotchas learned (from task results and handoffs)

${material}\n\n${tasks}${verified}`);
    if (!card) throw new Error(`Local Ollama returned an empty skill card for ${name}.`);
    stagedCards.set(name,{fp,text:`# ${name} skill card\n_Written by Jarvis's local model on ${now.slice(0, 10)} from the project's own docs; check the sources before acting._\n\n${mask(card)}\n`});
  }
  await writePlaybook(d, taskDocs, feedback, talk, usage, now, log, progress,stagedCards,cards);
  for(const [name,{text}] of stagedCards)
    docs.push({project:name===PLAYBOOK?'server-hub':name,source:'skill card '+name+'.md',text});

  const fresh = [], has = d.prepare('SELECT 1 FROM chunks WHERE hash = ?');
  progress('Checking passages against the last completed index');
  for (const doc of docs) for (const p of splitPassages(doc.text)) {
    const h = sha(`${doc.project}\n${doc.source}\n${p.text}`); if (seen.has(h)) continue; seen.add(h);
    if (rebuild || !has.get(h)) fresh.push({ h, project: doc.project, source: doc.source, heading: p.heading, text: p.text });
  }
  log(`${repos.length} projects, ${seen.size} passages, ${fresh.length} new to embed`);
  d.exec('CREATE TEMP TABLE staged AS SELECT * FROM chunks WHERE 0; CREATE TEMP TABLE retained(hash TEXT PRIMARY KEY)');
  const retain = d.prepare('INSERT INTO retained VALUES (?)');
  for (const h of seen) retain.run(h);
  const ins = d.prepare('INSERT INTO staged (hash, project, source, heading, text, embedding, seen) VALUES (?, ?, ?, ?, ?, ?, ?)');
  let width=rebuild?0:Number(d.prepare("SELECT value FROM meta WHERE key='embedWidth'").get()?.value || 0);
  for (let i = 0; i < fresh.length; i += 64) {
    progress(`Indexing new passages with Ollama: ${i} of ${fresh.length} staged`);
    const batch = fresh.slice(i, i + 64), vecs = await embed(batch.map(b => `${b.project} · ${b.source} · ${b.heading}\n${b.text}`),undefined,model);
    for(const v of vecs)width=validateWidth(v,width);
    batch.forEach((b, k) => ins.run(b.h, b.project, b.source, b.heading, b.text, Buffer.from(new Float32Array(vecs[k]).buffer), now));
  }
  progress('Publishing the new search index');
  d.exec('BEGIN IMMEDIATE');
  try {
    if(rebuild)d.exec('DELETE FROM chunks');
    publishModel(d,model,width);
    d.exec('INSERT INTO chunks (hash, project, source, heading, text, embedding, seen) SELECT hash, project, source, heading, text, embedding, seen FROM staged');
    const gone = d.prepare('DELETE FROM chunks WHERE hash NOT IN (SELECT hash FROM retained)').run().changes;
    d.exec("DELETE FROM meta WHERE key LIKE 'card:%' OR key LIKE 'publishedCard:%'");
    const publish=d.prepare('INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)');
    publish.run('cardSnapshot','1');
    for(const [name,card] of stagedCards)publish.run('publishedCard:'+name,JSON.stringify(card));
    d.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('learnedAt', new Date().toISOString());
    d.exec('COMMIT');
    log(`removed ${gone} outdated passages`);
  } catch (e) { if (d.isTransaction) d.exec('ROLLBACK'); throw e; }
  // Markdown mirrors are for the owner. Bot readers always use the committed snapshot.
  for(const [name,{text}] of stagedCards){
    const file=path.join(KB_DIR,'skills',name+'.md');
    const tmp=file+'.'+crypto.randomUUID()+'.tmp';
    try{
      if(fs.existsSync(file) && fs.readFileSync(file,'utf8')===text)continue;
      fs.writeFileSync(tmp,text,{mode:0o600,flag:'wx'});
      fs.renameSync(tmp,file);
    }catch{
      try{fs.unlinkSync(tmp);}catch{}
      log('Could not export a skill card. Published index is intact.');
    }
  }
  return { projects: repos.length, passages: seen.size, embedded: fresh.length };
}

// The brain's own notes (owner, Dec 2: Ollama "should be the one learning from the other agents ... and the fixes of
// communications so that it can become the brain we want"). Written from every task's how-it-went record, the agent
// switches, the usage log, the owner's reviews and his phrases/corrections. Kept as skills/agents-playbook.md, indexed
// like the project cards so `ask`, chat and the local agent can use it. It records; it never changes routing by itself.
const PLAYBOOK = 'agents-playbook';
function reuseCard(d,cards,name,fp){
  const data=d.prepare('SELECT value FROM meta WHERE key=?').get('publishedCard:'+name);
  if(!data)return false;
  let previous;
  try{previous=JSON.parse(data.value);}catch{return false;}
  if(previous?.fp!==fp || typeof previous.text!=='string' || !previous.text)return false;
  cards.set(name,previous);
  return true;
}
async function writePlaybook(d, taskDocs, feedback, talk, usage, now, log, progress,stagedCards,cards) {
  const recent = taskDocs.slice(-40).map(t => `--- ${t.project} · ${t.source} ---\n${t.text.replace(/(Plan|Agent answer|Agent-reported outcome):\n[\s\S]*/, m => m.slice(0, 700))}`).join('\n\n').slice(0, 45000);
  const reviews = feedback.sort((a, b) => a.ratedAt - b.ratedAt).slice(-10).map(r => `--- ${r.source} ---\n${r.ownerNote}`).join('\n\n');
  const reportsDir = path.join(HOME, 'hub', 'bakeoff');
  const reports = fs.existsSync(reportsDir) ? fs.readdirSync(reportsDir).filter(f => /^\d{4}-\d\d-\d\d-(fast|agent)\.md$/.test(f)).sort().slice(-4)
    .map(f => fs.readFileSync(path.join(reportsDir, f),'utf8').slice(-2000)).join('\n') : '';
  const material = [recent, reports, usage.map(u => u.text).join('\n'), talk.map(t => t.text).join('\n'), reviews && `Owner reviews:\n${reviews}`].filter(Boolean).join('\n\n');
  if (!material.trim()) return;
  const fp = sha('playbook-v5\n'+material);
  if(reuseCard(d,stagedCards,PLAYBOOK,fp) || !cards)return;
  log('writing the agents playbook'); progress('Writing the agents playbook with Ollama');
  const card = await generate(`You are Jarvis, the owner's home AI hub, learning from the coding agents you dispatch (Claude Code and Codex) and from how the owner talks to you. From the material below, write your playbook. Markdown, under 600 words, these headings:
Bridges founders and X3 owners can ask “What’s left?” or “Did the tests pass?” in project channels with tasks enabled. A patch check alone does not verify app behavior. Channel approvals and branch review still apply.
New editable autopilot goals allow one local retry per cycle for a busy port or resource. Report it separately from first-pass success. Unclassified failures need inspection before repair.
“What should we do next?” ranks existing tasks without starting a plan or calling an agent. In HQ add “on X3” to focus on a project. In Bridges founders and X3 owner channels it covers only the requester’s tasks in that channel.
New editable Retro goals check desktop and phone layout in offline WebKit after a successful build. The preview lists this check. It measures overflow, control access and catalog navigation. It cannot verify a physical phone or visual quality.
Repair credit requires a file change, passing checks and clear review of the tested commit. A merged fix must match that revision before the same goal can reuse it as a reference. Confirm task merges in the same account and channel as the preview.
Missing prerequisites before planning can receive two automatic rechecks on new editable goals. Check the reported time before restarting. Jarvis does not install missing packages or change permissions.
In owner HQ type “Show my X3 dashboard” for X3 or say “Show my mobile dashboard” for the overview. X3 and Bridges voice exclusions still apply. Tap Open dashboard. What changed? lists up to 12 recorded HQ plan milestones from the last seven days. Watch for 5 min checks the selected view every 15 seconds and updates the private card on change. Refresh or switching projects stops watching. Hear briefing speaks the status. Save copy includes all HQ project summaries and recent milestones. The dashboard cannot approve or start work.
In owner HQ “What will you work on next?” shows your current autopilot queue. Due review retries come first, then saved plans, then ready projects with fewer cycles used. At equal cycle counts new work precedes retries and X3 leads ties. Agent capacity and project readiness can change the order.
Ask Why is X3 stuck? in owner HQ to see the current blocker and next safe step for a saved goal. The question cannot resume or renew work.
Owner HQ autopilot needs a confirmed seven-day goal. X3, Hub, Retro and explicitly isolated Crease on the Mac can proceed to branch edits, local checks and one repair. Other projects stop at planning. Wait for owner review and merge. Use autopilot status or pause autopilot in owner HQ.
In Discord owner HQ, autopilot overnight previews extra capacity for existing local Hub and isolated Mac Crease goals. Confirmation lasts one night until 8 am Eastern. Counts roll over 24 hours, including earlier usage. Stop autopilot overnight restores normal limits early.
In owner HQ “Show me the X3 roadmap” or “show me the project roadmap” shows recent merged milestones and proposed steps. “Renew autopilot for all” previews eligible goals for another seven days. Only the original owner can confirm here. Pauses and unfinished work require review.
For selected projects use “start autopilot for X3 and Bridges”. With “then” the next project waits for the preceding goal’s first qualifying merge or the owner’s explicit acceptance of a planner completion report. New editable handoffs check the original suite and independent review on the merged revision. Plan-only projects keep manual merge handoffs. Ask “What can you work on next?” for blockers.
Owner HQ accepts “merge 76 through 83 and update” for consecutive server-hub PRs. Preview and confirm once. Merge alone omits the update. A bare number refers to a PR, T76 to a task. Cancel batch stops subsequent requests.
For new editable goals require a changed line and a goal explanation from the reviewer. Unavailable reviews get one delayed read-only retry. New goals check local prerequisites and request an independent paid review after successful checks. Retro can prepare missing Playwright browsers listed in the confirmation. Include offline to skip browser downloads. Read details T<n> for a review finding.
In HQ, “Keep working automatically on X3: check scheduling; Retro: check saves” previews separate goals. Ask “What’s blocked?” for decisions. One delayed planning retry per newly confirmed goal is allowed for transient fetch failures or local planning usage limits.
In HQ “Test my local models” checks code repair choices, retrieval, numeric image transcription and routing on synthetic inputs. “Stop model tests” cancels an active comparison. These checks are separate from live project validation and never change models.
“Should we switch models?” checks installed model digests and the last owner bake-off. A changed model or a result over 30 days old needs retesting. Synthetic scores alone cannot select a replacement.
The 96 synthetic router cases cover all eight projects, spelling, follow-ups, switches, read-only boundaries, ordered requests, refusals and second-step task IDs without execution. Ask “How are my models doing?” for scores. Runtime errors are separate from routing misses. Never treat these as owner holdout results.
Model watch checks public Ollama listings daily. Support proposals are unconfirmed. Disk size does not establish runtime fit. Never install or change a model based on a listing.
Teach one reusable report or project route at a time. A correction cannot overwrite explicit teaching. Teach the phrase again to replace it. Chained requests and task references are unsuitable as shortcuts.
An empty or inconsistent Hub test report blocks installation. X3 checks need at least one real pass after skips and expected failures. Inspect discovery and the runner summary before attempting a repair.
The Mac console answers “What passed?”, “What failed?” and “What happened to T42?” from visible HQ records. Choose Overview for all projects. A project selection limits follow-ups. Use Discord details for older records.
In owner HQ, ask how agents are improving for recent task IDs and verified outcomes on assigned checks. Unmeasured assignments lack a usable target result. Repeated misses prompt a different hypothesis within the existing scope.
Router practice and the held-out comparison reject extra steps, revisions or task references on single-step phrases. When scoring changes, rerun bakeoff fast before recommending a switch.
Keep restricted project names and aliases such as gym, X three and BTB out of voice and main learning. Use the appropriate project channel and typed requests. Separate project learning settings still apply.
Ask “How’s X3 doing?” in owner HQ for standing goal progress. A new goal has one repair per cycle shared between tests and review. A corrected commit gets fresh checks and can receive a second paid review.
Proposed next steps need fresh planning. A saved plan waiting for idle time resumes automatically when eligible. Interrupted agent runs require review.
In owner HQ, “How are my projects doing?” summarizes recorded checks, recurring failures, waiting reviews, and weekly autopilot build results. Suggested checks come from repeated categories within one goal. Reproduce before inferring a common cause. These are historical observations. Use the recorded suite and age when explaining them.
For newly confirmed local projects with local help on, Ollama can recommend tracked filenames for paid planning, including planning-only Bridges and Trading. Remote PA PC and Base44 plans skip this step. Details show suggestions. File overlap measures relevance only. The project report includes all projects even without check history.
Autopilot status shows the rolling paid attempt allowance. Manual requests are separate. Each retry, fallback and review consumes an attempt. Subscription usage can differ.

## Who does what (which agent and model each project uses, and what kind of work each handles well)
## How the agents work (patterns in how they plan and build: files they touch, how long runs take, what gets merged vs dismissed)
## Where they struggle (hangs, usage limits, empty answers, rejected models, plans the owner discarded, and on which projects)
## How the owner talks to me (his phrasings and corrections, so I read him right the first time)
## Lessons for next time (short, concrete rules drawn only from the material)

${material}`, 32768);
  if (!card) throw new Error('Local Ollama returned an empty agents playbook.');
  stagedCards.set(PLAYBOOK,{fp,text:`# Jarvis agents playbook\n_Written by Jarvis's local model on ${now.slice(0, 10)} from task records, agent usage, owner reviews and owner phrasing; check the tasks before acting on it._\n\n${mask(card)}\n`});
}
function skillCard(name){
  if(!/^[\w.-]+$/.test(name))return null;
  const file=path.join(KB_DIR,'kb.sqlite');
  if(fs.existsSync(file)){
    const d=new DatabaseSync(file,{readOnly:true});
    try{
      const rows=d.prepare("SELECT key,value FROM meta WHERE key IN ('cardSnapshot',?)").all('publishedCard:'+name);
      if(rows.some(r=>r.key==='cardSnapshot')){
        const row=rows.find(r=>r.key==='publishedCard:'+name);
        return row?JSON.parse(row.value).text:null;
      }
    }finally{d.close();}
  }
  // Older installations have only the file until the first successful refresh.
  try{return fs.readFileSync(path.join(KB_DIR,'skills',name+'.md'),'utf8');}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
}
function playbook(){try{return skillCard(PLAYBOOK);}catch{return null;}}

// ---------- asking ----------
function cosine(a, b) { let s = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return s / (Math.sqrt(na * nb) || 1); }
async function search(question, k = 8, project = null, stop) {
  if (!Number.isSafeInteger(k) || k < 1) return [];
  const scope = project ? ' WHERE project = ?' : " WHERE lower(project) NOT LIKE 'bridges%' AND lower(project) NOT IN ('btb','brilliance','bridgemetric')";
  const args = project ? [project] : [];
  const published = d => d.prepare("SELECT value FROM meta WHERE key='embedModel'").get()?.value || legacyModel;
  // Don't hold a SQLite snapshot while waiting for Ollama. If a migration
  // publishes during embedding, retry once against the newly published model.
  for (let attempt = 0; attempt < 2; attempt++) {
    stop?.throwIfAborted();
    const initial = db();
    let model;
    try {
      if (!initial.prepare('SELECT 1 FROM chunks' + scope + ' LIMIT 1').get(...args)) return [];
      model = published(initial);
    } finally { initial.close(); }
    await checkWeights(model, stop);
    const [q] = await embed([question], stop, model);
    stop?.throwIfAborted();
    const d = db();
    try {
      d.exec('BEGIN');
      if (published(d) !== model) continue;
      const best = [];
      const rows = d.prepare('SELECT rowid AS id, embedding FROM chunks' + scope + ' ORDER BY rowid');
      for (const {id, embedding} of rows.iterate(...args)) {
        if (embedding?.byteLength !== q.length * 4) throw Error('Search vector dimensions differ from the published index.');
        const score = cosine(q, new Float32Array(embedding.buffer, embedding.byteOffset, q.length));
        if (!Number.isFinite(score)) throw Error('Invalid published search vector.');
        if (best.length === k && score <= best.at(-1).score) continue;
        let i = best.length;
        while (i && best[i-1].score < score) i--;
        best.splice(i, 0, {id, score});
        if (best.length > k) best.pop();
      }
      const passage = d.prepare('SELECT project, source, heading, text FROM chunks WHERE rowid = ?');
      return best.map(({id, score}) => ({...passage.get(id), score}));
    } finally { d.close(); }
  }
  throw Error('Search model changed during both attempts. Try again.');
}
// Context block for chat: the best passages above a similarity floor, or '' when nothing relevant is known.
async function contextFor(question, k = 5, floor = 0.55, project = null, stop) {
  try {
    const hits = (await search(question, k, project,stop)).filter(h => h.score >= floor);
    return hits.length ? hits.map((h, i) => `[${i + 1}] ${h.project} · ${h.source}${h.heading ? ' · ' + h.heading : ''}\n${h.text}`).join('\n\n') : '';
  } catch { return ''; }
}
async function channelContext(question, project) {
  if (!['bridges-app','x3-discord-admin-ai'].includes(project)) return '';
  const hits = await search(question,8,project).catch(()=>[]);
  return hits.filter(h => h.score>=0.55 && /^[\w./-]+\.(?:md|txt)$/i.test(h.source)).map(h=>h.source+'\n'+h.text).join('\n').slice(0,6000);
}
// Supplement semantic hits with current first-party references. Older tasks and
// changelogs often use the same terms. Keep retrieval separate from quiz grading.
function referenceHits(question,project){
  if(project && project!=='server-hub')return [];
  const model=/\b(models?|brain|ollama|routing|reviewer|vision|photos?|embeddings?)\b/i.test(question);
  const commands=/\b(command|jarvis|which|how|when|settings|default|schedule|what time)\b/i.test(question);
  const hits=model?modelsMaterial():[];
  if(!commands)return hits;
  const words=text=>new Set((text.toLowerCase().match(/[a-z0-9]+/g)||[])
    .filter(w=>w.length>2&&!/^(show|shows|what|that|which|where|when|how|the|for|with|this|from|and|are|does|can|jarvis|command|default|after|current)$/.test(w))
    .map(w=>w.replace(/ies$/,'y').replace(/s$/,'').replace(/ing$/,'')));
  const query=words(question);
  if(!query.size)return hits;
  const d=db();
  try{
    const rows=d.prepare("SELECT project,source,heading,text FROM chunks WHERE project='server-hub' AND source='docs/COMMANDS.md'");
    const best=[];
    for(const row of rows.iterate()){
      const terms=words(row.text),title=words(row.heading||'');
      let overlap=0,score=0;
      for(const w of query)if(terms.has(w)){overlap++;score+=title.has(w)?2:1;}
      if(!overlap || (overlap<2 && query.size>1 && score<2))continue;
      best.push({row,score:score/Math.log(10+terms.size)});
    }
    hits.push(...best.sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.row));
  }finally{d.close();}
  return hits;
}
async function answer(question, project = null) {
  // Formatting instructions should guide generation, not similarity search.
  const topic=question.replace(/\?\s+(?:give|reply|answer|return|respond|cite)\b[\s\S]*$/i,'?');
  const retrieved = await search(topic, 8, project);
  if (!retrieved.length) return 'The knowledge base is empty so far. It fills in after the first nightly learning run (`learn`).';
  const hits=referenceHits(topic,project);
  const currentRoles=(!project || project==='server-hub') && modelsMaterial()[0];
  for(const h of retrieved){
    if(h.score<0.55||hits.length>=8)continue;
    if(h.project==='server-hub'&&h.source==='Jarvis settings'&&currentRoles){
      if(!hits.some(x=>x.source===h.source&&x.project===h.project))hits.push(currentRoles);
      continue;
    }
    if(hits.some(x=>x.project===h.project && x.source===h.source && x.text===h.text))continue;
    hits.push(h);
  }
  if (!hits.length) return 'I could not find a relevant passage in the knowledge index.';
  const ctx = hits.map((h, i) => `[${i + 1}] ${h.project} · ${h.source}${h.heading ? ' · ' + h.heading : ''}\n${h.text}`).join('\n\n');
  const a = await generate(`Answer the question from these passages of our own project knowledge base. Prefer current settings and command reference passages over historical notes. Cite each answer with its passage numbers, such as [2]. If the passages do not answer the question, reply INSUFFICIENT_EVIDENCE.\n\nQuestion: ${question}\n\n${ctx}`, 16384, true);
  return citedAnswer(a,hits);
}
function citedAnswer(a,hits) {
  const refs = [...new Set([...a.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1])))];
  if (/INSUFFICIENT_EVIDENCE/i.test(a) || !refs.length || refs.some(n=>n<1 || n>hits.length)) {
    return 'I could not verify an answer from the retrieved passages.';
  }
  const sources = refs.map(n => {
    const h = hits[n-1];
    return `- [${n}] ${h.project} · ${h.source}`;
  }).join('\n');
  return `${a}\n\n_Sources:_\n${sources}`;
}
let observedModel = null;
// The local models Jarvis's settings use, as one passage (Dec 17). A probe asked "which local model is Jarvis's
// brain?" and the best note was a November status line naming an old model; this passage always says what is set now.
// Model names only; the fallbacks match the places that call each model.
let MODELS = null;
function modelsMaterial() {
  if (!MODELS || !Object.values(MODELS).some(Boolean)) return []; // nothing set: say nothing rather than guess
  const m = MODELS, base = m.OLLAMA_MODEL || 'qwen3:30b';
  const text = ['## Local models in use now', 'Jarvis\'s local models in use now (from its settings; they all run on this Mac through Ollama):',
    `- Main brain (answers, local agent, planning): ${m.OLLAMA_AGENT_MODEL || base}`,
    `- Fast helper (routing messages, quick chat): ${m.OLLAMA_FAST_MODEL || base}`,
    `- Reviewer (local first-pass review): ${m.OLLAMA_REVIEW_MODEL || m.OLLAMA_AGENT_MODEL || base}`,
    '- Research specialist (read-only, requires local research check): '+(m.OLLAMA_RESEARCH_MODEL||'off'),
    '- Repair specialist (practice and advisory only): '+(require('./repair-specialist').model(m)||'off'),
    `- Eyes (photos): ${m.OLLAMA_VISION_MODEL || base}`,
    `- Knowledge-base search embeddings: ${EMBED_MODEL}`,
    'Test results and the history of model changes are in docs/MODEL_PLAN.md. `exam <model>` compares another installed model with the brain.'].join('\n');
  return [{ project: 'server-hub', source: 'Jarvis settings', text: mask(text) }];
}
function configure(cfg) {
  MODELS = Object.fromEntries(['OLLAMA_MODEL','OLLAMA_AGENT_MODEL','OLLAMA_FAST_MODEL','OLLAMA_REPAIR_MODEL','OLLAMA_RESEARCH_MODEL','OLLAMA_REVIEW_MODEL','OLLAMA_VISION_MODEL']
    .map(k => [k, String(cfg[k] || '').trim()]));
  const url = cfg.OLLAMA_URL || OLLAMA;
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) throw Error('Knowledge requires local Ollama');
  OLLAMA = url;
  EMBED_MODEL = cfg.KB_EMBED_MODEL?.trim() || process.env.KB_EMBED_MODEL || legacyModel;
  CHAT_MODEL = cfg.OLLAMA_AGENT_MODEL || cfg.OLLAMA_MODEL || CHAT_MODEL;
  observedModel = null;
}
function modelStatus() {
  const d=db();
  try {
    const model=d.prepare("SELECT value FROM meta WHERE key='embedModel'").get()?.value;
    return 'Knowledge generation: '+CHAT_MODEL+' · last ask reply this session: '+(observedModel || 'unobserved')+
      '\nSearch index · '+(model || 'unversioned')+' · configured '+EMBED_MODEL+
      (model!==EMBED_MODEL?' · check learn status':'');
  } finally {d.close();}
}
// Show document names and counts on the paired dashboard. Do not send paths or passages.
const personalKeys=['x3','sixes','retro','hub','crease','trading'];
const restrictedLibrary=/bridges|brilliance|bridgemetric|(?:^|[^a-z0-9])btb(?:[^a-z0-9]|$)|client|private|password|staff|athlete/i;
function catalogTitle(source){
  if(!source||SECRET_FILE.test(source)||restrictedLibrary.test(source))return null;
  const title=path.basename(source);
  return /^[a-z][a-z0-9 _-]{0,70}\.(md|txt)$/i.test(title)?title:null;
}
// Literal matches within one local passage. Never expose snippets, paths, scores or queries.
function libraryMatches(query,scope){
  const file=path.join(KB_DIR,'kb.sqlite');
  const docs={},words=query.trim().toLowerCase().split(/\s+/);
  if(!fs.existsSync(file)||query.trim().length<3||query.length>80||words.length>8)return docs;
  const {NAME_OF}=require('./project-catalog');
  const d=new DatabaseSync(file,{readOnly:true});
  try{
    const match=words.map(()=>'instr(lower(text),?)>0').join(' AND ');
    const search=d.prepare('SELECT source,text FROM chunks WHERE project=? AND '+match+' LIMIT 500');
    for(const [repo,key] of Object.entries(NAME_OF)){
      if(!personalKeys.includes(key)||!Array.isArray(scope[key]))continue;
      const eligible=new Set(scope[key]);
      if(!eligible.size)continue;
      const titles=new Set();
      for(const {source,text} of search.iterate(repo,...words)){
        const title=catalogTitle(source);
        if(!title||!eligible.has(title)||restrictedLibrary.test(text)||/redacted|masked|secret|credential|@|\btoken\b/i.test(text))continue;
        titles.add(title);
        if(titles.size>=25)break;
      }
      if(titles.size)docs[key]=[...titles].sort();
    }
    return docs;
  }finally{d.close();}
}
let cachedCatalog=null;
function libraryCatalog(now=Date.now()){
  if(cachedCatalog && now>=cachedCatalog.at && now-cachedCatalog.at<60000)return cachedCatalog.value;
  const file=path.join(KB_DIR,'kb.sqlite');
  if(!fs.existsSync(file))return null;
  const d=new DatabaseSync(file,{readOnly:true});
  try{
    const counts={},docs={};
    const {NAME_OF}=require('./project-catalog');
    for(const {project,source,n} of d.prepare('SELECT project, source, count(*) n FROM chunks GROUP BY project,source ORDER BY source').iterate()){
      const key=project==='hub'?'hub':NAME_OF[project];
      if(!personalKeys.includes(key))continue;
      counts[key]=(counts[key]||0)+n;
      const title=catalogTitle(source);
      if(!title)continue;
      const titles=docs[key]??=[];
      if(titles.length<100&&!titles.includes(title))titles.push(title);
    }
    const value={counts,docs};
    cachedCatalog={at:now,value};
    return value;
  }finally{d.close();}
}
function stats() {
  const d = db(); const n = d.prepare('SELECT project, COUNT(*) n FROM chunks GROUP BY project ORDER BY n DESC').all();
  const at = d.prepare("SELECT value FROM meta WHERE key = 'learnedAt'").get();
  const cards = d.prepare("SELECT 1 FROM meta WHERE key='cardSnapshot'").get()
    ? d.prepare("SELECT key FROM meta WHERE key LIKE 'publishedCard:%' ORDER BY key").all().map(r=>r.key.slice('publishedCard:'.length)+'.md')
    : fs.readdirSync(path.join(KB_DIR, 'skills')).filter(f => f.endsWith('.md'));
  d.close();
  return { learnedAt: at?.value || null, passages: n, skillCards: cards };
}

function learnStatus() {
  const file = path.join(KB_DIR, 'kb.sqlite');
  if (!fs.existsSync(file)) return 'No learning run recorded yet.';
  const d = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = d.prepare("SELECT key, value FROM meta WHERE key IN ('learnedAt','learnProgress')").all();
    const values = Object.fromEntries(rows.map(r => [r.key, r.value]));
    const last = values.learnedAt ? `Last published index: ${values.learnedAt}.` : 'No completed search index yet.';
    if (!values.learnProgress) return last;
    let progress;
    try{progress=JSON.parse(values.learnProgress);}catch{}
    if(!['working','complete','failed'].includes(progress?.state) || !Number.isFinite(Date.parse(progress.at)) ||
      typeof progress.phase!=='string')return 'Learning progress unavailable. '+last;
    const {at,state,phase}=progress;
    const label = { working: 'Last reported step', complete: 'Learning completed', failed: 'Learning stopped during this step' }[state];
    return `${label} (${at}): ${phase}.\n${last}`;
  } finally { d.close(); }
}

module.exports = { libraryMatches, libraryCatalog, lessonsMaterial, modelsMaterial, recoveryStatus, skillCard, citedAnswer, configure, modelStatus, taskMaterial, channelContext, learn, search, answer, contextFor, stats, mask, learnStatus, playbook, howItWent, reindex, stopReindex };

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  (async () => {
    if (cmd === 'learn' || cmd === 'ask') {
      const settings = require('./bot-settings').loadEnv(path.join(HOME,'.jarvis-bot.env'), {required:true});
      configure(settings);
      require('./training').configure(settings);
    }
    if (cmd === 'learn') {
      // Dec 16 (owner): heat safety. The nightly run is background work: it waits (up to 45 min) while Jarvis is warm
      // or hotter, and stops if Jarvis gets hot while it runs. SQLite rolls back the unfinished step; the previous
      // index stays.
      const heat = require('./heat-guard'), settings = require('./bot-settings').loadEnv(path.join(HOME,'.jarvis-bot.env'), {required:false});
      const level = () => heat.currentLevel({ cfg: settings }).catch(() => 0);
      for (let waited = 0; await level() >= 1; waited++) {
        if (waited >= 45) { console.log('Skipped tonight: Jarvis stayed warm for 45 minutes (heat safety).'); return; }
        await new Promise(r => setTimeout(r, 60000));
      }
      const watch = setInterval(async () => {
        if (await level() >= 2) { console.log('Stopped: Jarvis got hot during learning (heat safety). The previous index is kept.'); process.exit(75); }
      }, 60000);
      watch.unref();
      console.log(await learn({ cards: !rest.includes('--no-cards') }));
      clearInterval(watch);
    }
    else if (cmd === 'ask') console.log(await answer(rest.join(' ')));
    else if (cmd === 'stats') console.log(JSON.stringify(stats(), null, 2));
    else if (cmd === 'status') console.log(learnStatus());
    else { console.error('Usage: node knowledge.js learn [--no-cards] | ask "<question>" | stats | status'); process.exitCode = 2; }
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}
