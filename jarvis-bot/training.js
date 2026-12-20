'use strict';
// Training examples for Jarvis's local model (owner, Dec 2: the local model's goal is to become as capable as the paid
// agents; step 1 is collecting what they do now, with the owner's verdicts, so it can be fine-tuned later).
// Each example is a chat-format record (system / user / assistant), ready for MLX or Ollama fine-tuning, plus `meta`
// with the owner's verdict. Kept on this Mac only (~/hub/training, mode 600). Secrets are masked. Nothing is uploaded.
//   examples.jsonl  one example per task step (plan, look, build) and per phrase the owner taught or corrected
//   prompts/<id>-<kind>.txt, diffs/<id>.patch   raw material saved by tasks.js when the agent ran
// The file is merged, not rebuilt: an example whose task is gone keeps its last verdict.
const fs = require('fs'), path = require('path'), os = require('os');

const HOME = os.homedir();
const DIR = process.env.TRAINING_DIR || path.join(HOME, 'hub', 'training');
const FILE = path.join(DIR, 'examples.jsonl');
const TASKS_FILE = path.join(HOME, 'hub', 'tasks', 'tasks.json');
const PHRASES_FILE = path.join(HOME, 'hub', 'phrases.json');
const MAX_PROMPT = 24000, MAX_OUT = 24000, MAX_DIFF = 120000;
const SYSTEM = {
  plan: "You are Jarvis's coding agent. Read the project and write a read-only plan for the owner's request.",
  look: "You are Jarvis's coding agent. Answer the owner's question about the project from its files.",
  do: "You are Jarvis's coding agent. Carry out the approved plan in the project, then summarise what changed and show the diff.",
  spelling: "Fix the spelling, typos and grammar in the owner's message. Keep his words and meaning; change nothing else.",
  route: "You are Jarvis's router. Turn the owner's message into a JSON route: intent, action, project.",
  admin: "You turn the X3 gym Discord owner's admin request into JSON steps from Jarvis's fixed list of admin operations.",
};

const mask = s => String(s || '')
  .replace(/\b(sk|pk|rk|ghp|gho|github_pat|xox[abp]|AIza)[-_A-Za-z0-9]{16,}/g, '[masked]')
  .replace(/\b(AK|PK)[A-Z0-9]{16,}\b/g, '[masked]')
  .replace(/\b[MN][A-Za-z\d]{23,}\.[\w-]{6}\.[\w-]{27,}\b/g, '[masked]')
  .replace(/\b(eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,})\b/g, '[masked]')
  .replace(/((?:api[_-]?key|token|secret|password)\s*[=:]\s*)\S{8,}/gi, '$1[masked]');

function ensureDirs() { for (const d of [DIR, path.join(DIR, 'prompts'), path.join(DIR, 'diffs')]) fs.mkdirSync(d, { recursive: true, mode: 0o700 }); }
function writePrivate(file, text) { ensureDirs(); fs.writeFileSync(file + '.tmp', text, { mode: 0o600 }); fs.renameSync(file + '.tmp', file); }

// Called by tasks.js when an agent runs / a build finishes. Never throws: training material must not break a task.
function savePrompt(id, kind, prompt) { try { writePrivate(path.join(DIR, 'prompts', `${id}-${kind}.txt`), mask(prompt).slice(0, MAX_PROMPT)); } catch {} }
function saveDiff(id, diff) { try { if (diff && diff.trim()) writePrivate(path.join(DIR, 'diffs', `${id}.patch`), mask(diff).slice(0, MAX_DIFF)); } catch {} }
const readOr = (f, d = null) => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };

function planVerdict(t) {
  if (t.kind === 'look' || t.status === 'answered') return 'answered';
  if (t.approved || ['working', 'done'].includes(t.status) || t.doneBy) return 'approved';
  if (t.status === 'superseded') return 'replaced';
  if (t.status === 'discarded' || t.dismissed) return 'rejected';
  if (t.status === 'failed') return 'failed';
  return 'pending';
}
function buildVerdict(t) {
  if (t.merged || t.mergedOutside) return 'merged';
  if (t.empty) return 'changed nothing';
  if (t.status === 'discarded' || t.dismissed) return 'rejected';
  if (t.status === 'failed') return 'failed';
  if (t.pushed) return 'pushed';
  return 'pending';
}

function fromTask(t) {
  const out = [], base = { ...(t.training !== undefined && {training:t.training}), ...(t.profile && {profile:t.profile}), repo: t.repo, machine: t.machine || 'jarvis', tier: t.tier || null, model: t.model || null,
    ownChoice: !!t.ownChoice, switches: t.switches || [], created: t.created || null };
  if (t.plan) {
    const kind = t.kind === 'look' || t.status === 'answered' ? 'look' : 'plan';
    const user = readOr(path.join(DIR, 'prompts', `${t.id}-plan.txt`)) || `Project: ${t.repo}\nRequest: ${t.request || ''}`;
    out.push({ key: `${t.id}:${kind}`, kind, user, assistant: t.plan, meta: { ...base, task: t.id, agent: t.agent,
      verdict: kind === 'look' && t.acceptedLook === require('node:crypto').createHash('sha256').update(t.plan).digest('hex') ? 'accepted' : planVerdict(t), localTried: !!t.localTried } });
  }
  if (t.summary || t.doneBy) {
    const diff = readOr(path.join(DIR, 'diffs', `${t.id}.patch`), '');
    const user = readOr(path.join(DIR, 'prompts', `${t.id}-do.txt`)) || `Project: ${t.repo}\nRequest: ${t.request || ''}\nApproved plan:\n${t.plan || ''}`;
    out.push({ key: `${t.id}:do`, kind: 'do', user, assistant: `${t.summary || ''}${diff ? `\n\n\`\`\`diff\n${diff}\n\`\`\`` : ''}`,
      meta: { ...base, task: t.id, agent: t.doneBy || t.agent, verdict: buildVerdict(t), files: t.files || [], hasDiff: !!diff } });
  }
  return out;
}

// Project names and aliases can arrive as speech, command tokens or filenames.
// Normalize for the exclusion check only. Never rewrite the owner's message.
function restrictedProject(value) {
  const text=String(value||'').normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'');
  return /bridges|bridgemetric|(?:^|[^a-z0-9])(?:btb|b[\s.-]+t[\s.-]+b|brilliance|gym|(?:x|ex)[\s_\u2010-\u2015-]*(?:3|three))(?:[^a-z0-9]|$)/i.test(text);
}
function mayLearn(row) {
  // Bridges and X3 never go into Jarvis's MAIN training space (owner rule for Bridges, Dec 4/7). Since Dec 8 they learn
  // in their own separate spaces instead (collectSegments below).
  if(!row || row.training==='never' || row.training==='off' || row.training===false ||
     row.profile && row.profile!=='owner')return false;
  const text=[row.repo,row.text,row.request,row.originalMessage,row.route?.project,row.route?.action].join(' ');
  return !restrictedProject(text) && !/\[masked\]/i.test(mask(text));
}
function collect() {
  let state = {};
  try {
    state = JSON.parse(fs.readFileSync(TASKS_FILE,'utf8'));
    if (!state?.tasks || typeof state.tasks !== 'object' || Array.isArray(state.tasks)) throw Error('Invalid task history');
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const old = new Map();
  for (const l of String(readOr(FILE, '')).split('\n').filter(Boolean)) {
    try {
      const e=JSON.parse(l);
      if(['route','spelling'].includes(e.meta.kind) || !mayLearn(e.meta))continue;
      if(e.meta.kind==='plan' && typeof e.messages?.[1]?.content==='string')
        e.messages[1].content=withoutProjectHint(e.messages[1].content);
      if(!restrictedProject(JSON.stringify(e)) && e.messages.every(m=>!restrictedProject(m.content)))old.set(e.meta.key,e);
    } catch {}
  }
  const fresh = [];
  for (const t of Object.values(state.tasks || {})) {
    if (mayLearn(t) && !(t.agent==='local' && t.kind==='look' && (t.dismissed || t.cancelRequested || t.status!=='answered'))) {
      for(const row of fromTask(t)){
        // The standard routing hint enumerates every project, even on unrelated plans.
        const user=row.kind==='plan'?withoutProjectHint(row.user):row.user;
        if(restrictedProject(user) || restrictedProject(row.assistant) || restrictedProject(JSON.stringify(row.meta))){
          old.delete(row.key);
          continue;
        }
        fresh.push({...row,user});
      }
    }
    else for (const kind of ['look','do','plan']) old.delete(t.id+':'+kind);
  }
  // Rebuild route rows from current memory so edits and withdrawals take effect.
  let phrases = [];
  try { phrases = JSON.parse(fs.readFileSync(PHRASES_FILE, 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  if (!Array.isArray(phrases)) throw Error('Invalid phrase memory');
  for (const p of Array.isArray(phrases) ? phrases : []) if (p && p.text && p.route) {
    if (!mayLearn(p)) {old.delete('phrase:'+String(p.text).toLowerCase().trim()); continue;}
    fresh.push({ key: `phrase:${String(p.text).toLowerCase().trim()}`, kind: 'route', user: p.text,
      assistant: JSON.stringify({ intent: p.route.intent || null, action: p.route.action || null, project: p.route.project || null }),
      meta: { verdict: p.source === 'correction' ? 'inferred correction' : 'owner taught', ...(p.source === 'voice' && {source:'voice'}), ...(p.training !== undefined && {training:p.training}), ...(p.profile && {profile:p.profile}) } });
  }
  // Dec 8: spelling/grammar pairs (what the owner typed → what it meant), for learning how the owner types.
  try { for (const s of require('./spelling').load()) fresh.push({ key: `spell:${String(s.typed).toLowerCase().trim()}`, kind: 'spelling', user: s.typed, assistant: s.corrected,
    meta: { verdict: s.source === 'command' ? 'command typo' : 'inferred correction' } }); } catch {}
  const now = new Date().toISOString();
  for (const e of fresh) {
    if (!String(e.assistant || '').trim()) continue;
    const prev = old.get(e.key);
    old.set(e.key, { messages: [{ role: 'system', content: SYSTEM[e.kind] }, { role: 'user', content: mask(e.user).slice(0, MAX_PROMPT) },
      { role: 'assistant', content: mask(e.assistant).slice(0, MAX_OUT + MAX_DIFF) }],
      meta: { key: e.key, kind: e.kind, ...e.meta,
        firstSeen: prev ? prev.meta.firstSeen : now, updated: now } });
  }
  writePrivate(FILE, [...old.values()].map(e => JSON.stringify(e)).join('\n') + (old.size ? '\n' : ''));
  const sm = summary([...old.values()]);
  try { sm.segments = collectSegments(state); } catch (e) { sm.segments = { error: e.message }; }
  return sm;
}

// Separate learning spaces (owner, Dec 8): "Jarvis can learn from the founders too, just filter it into a separate
// Bridges learning space so it won't get mixed up in Jarvis." Same for X3. Each segment has its own file under
// ~/hub/training/segments/<name>/ (mode 600). The main examples.jsonl, the router bake-off and any fine-tune of
// Jarvis's own model never read these files; mayLearn() still keeps Bridges and X3 out of the main space.
// Off switches in the settings file: BRIDGES_LEARNING=off, X3_LEARNING=off.
let settings = {};
function configure(cfg) { settings = cfg || {}; }
const SEGMENT_DIR = name => path.join(DIR, 'segments', name);
const SEGMENTS = {
  bridges: { on: () => settings.BRIDGES_LEARNING !== 'off', repo: /^bridges(?:-|$)/i,
    system: "You are Bridges to Brilliance's assistant. Sample data only; assessment scoring stays separate from AI explanations." },
  x3: { on: () => settings.X3_LEARNING !== 'off', repo: /^x3(?:-|$)/i,
    system: "You are the X3 gym's assistant. Nothing medical or personal." },
};
function collectSegments(state) {
  const out = {};
  for (const [name, seg] of Object.entries(SEGMENTS)) {
    const file = path.join(SEGMENT_DIR(name), 'examples.jsonl');
    if (!seg.on()) { out[name] = 'off'; continue; }
    const rows = [];
    // Channel tasks need an explicit opt-in even in their own project space.
    for (const t of Object.values(state.tasks || {})) if (t.training === 'on' && seg.repo.test(t.repo || '')) rows.push(...fromTask(t).map(r => ({ ...r, system: SYSTEM[r.kind] })));
    if (name === 'x3') {
      // X3 admin requests the owner confirmed and didn't undo (request -> the steps Jarvis planned).
      try { for (const a of require('./x3-admin-run').confirmed().filter(require('./x3-admin-run').learnable)) rows.push({ key: `admin:${a.id}`, kind: 'admin', user: a.request, system: SYSTEM.admin,
        assistant: JSON.stringify({ steps: a.ops }), meta: { verdict: 'owner confirmed', ...(a.routine && { routine: a.routine }) } }); } catch {}
    }
    const prev = new Map();
    for (const l of String(readOr(file, '')).split('\n').filter(Boolean)) { try { const e = JSON.parse(l); prev.set(e.meta.key, e); } catch {} }
    const active = new Set(rows.filter(r=>![r.user,r.assistant].some(v=>mask(v)!==v || /\[masked\]/i.test(v))).map(r=>r.key));
    for (const k of prev.keys()) if (!active.has(k)) prev.delete(k);
    const now = new Date().toISOString();
    for (const r of rows) {
      if (!active.has(r.key)) continue;
      if (!String(r.assistant || '').trim()) continue;
      const p = prev.get(r.key);
      prev.set(r.key, { messages: [{ role: 'system', content: r.system || seg.system }, { role: 'user', content: mask(r.user).slice(0, MAX_PROMPT) },
        { role: 'assistant', content: mask(r.assistant).slice(0, MAX_OUT + MAX_DIFF) }],
        meta: { key: r.key, kind: r.kind, segment: name, ...r.meta, firstSeen: p ? p.meta.firstSeen : now, updated: now } });
    }
    fs.mkdirSync(SEGMENT_DIR(name), { recursive: true, mode: 0o700 });
    writePrivate(file, [...prev.values()].map(e => JSON.stringify(e)).join('\n') + (prev.size ? '\n' : ''));
    out[name] = prev.size;
  }
  return out;
}

function withoutProjectHint(text){
  return text.replace(/^If what the owner asks for clearly lives in a different project than this one \([^\n]*\), reply with only one line: "WRONG PROJECT: <name> - <why, in a few words>" and nothing else\.$/gm,'');
}

function summary(list) {
  if (!list) { list = []; for (const l of String(readOr(FILE, '')).split('\n').filter(Boolean)) { try { list.push(JSON.parse(l)); } catch {} } }
  const by = (f) => list.reduce((a, e) => { const k = f(e); a[k] = (a[k] || 0) + 1; return a; }, {});
  return { total: list.length, byKind: by(e => e.meta.kind), byVerdict: by(e => e.meta.verdict), byAgent: by(e => e.meta.agent || 'owner'),
    good: list.filter(e => /^(approved|merged|accepted|owner taught)$/.test(e.meta.verdict)).length,
    withDiff: list.filter(e => e.meta.hasDiff).length, file: FILE };
}

module.exports = { mayLearn, restrictedProject, withoutProjectHint, collect, summary, savePrompt, saveDiff, mask, DIR, configure, collectSegments, SEGMENT_DIR };
