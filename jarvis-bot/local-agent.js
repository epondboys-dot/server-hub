// Jarvis's own agent on the local model (Ollama, on this Mac): answers questions about a project by searching the
// knowledge base and reading the project's files itself. Owner, Nov 28: "use Ollama and create its own AI agents for
// stuff like questions (for now; more in the future when it is intelligent enough)".
// Read-only by construction: its only tools list, read and search files inside one project folder. It never runs
// commands, never writes, never leaves the folder, never reads settings or key files. It must end with a confidence
// line; anything but "high" (or any error) hands the question to Claude Code / Codex, so a weak answer is never final.
'use strict';
const fs = require('fs');
const path = require('path');

const SECRET = /(^|\/)(\.env[^/]*|.*\.pem|.*\.key|id_[a-z0-9]+|.*credentials.*|.*secret.*|.*token.*|\.git|node_modules|\.venv|venv|dist|build|__pycache__)(\/|$)/i;
const MAX_FILE = 60000, MAX_ROUNDS = 8;

function inside(root, rel) {
  function check(p) {
    const r = path.relative(root, p).split(path.sep).join('/');
    if (r === '..' || r.startsWith('../') || path.isAbsolute(r)) throw new Error('outside the project');
    if (SECRET.test(r)) throw new Error('not readable (private or generated files)');
    return p;
  }
  const p = check(path.resolve(root, String(rel || '.')));
  return check(fs.realpathSync(p));
}
function listFiles(root, rel) {
  const dir = inside(root, rel);
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(d => !SECRET.test(path.relative(root, path.join(dir, d.name)).split(path.sep).join('/')))
    .slice(0, 200).map(d => d.isDirectory() ? d.name + '/' : d.name).join('\n') || '(empty)';
}
function readFile(root, rel, start = 1, lines = 200) {
  const p = inside(root, rel);
  const st = fs.statSync(p); if (!st.isFile()) throw new Error('not a file');
  const buf = Buffer.alloc(Math.min(st.size, 2_000_000));
  const fd = fs.openSync(p, 'r');
  let bytes;
  try { bytes = fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
  const text = buf.toString('utf8', 0, bytes).split('\n');
  const a = Math.max(1, Math.trunc(+start) || 1), n = Math.min(400, Math.max(1, Math.trunc(+lines) || 200));
  const suffix = bytes < st.size ? '\n(… file preview limited to the first 2 MB)' : a - 1 + n < text.length ? `\n(… ${text.length} lines in total)` : '';
  return text.slice(a - 1, a - 1 + n).map((l, i) => `${a + i}: ${l}`).join('\n').slice(0, MAX_FILE) + suffix;
}
function searchFiles(root, pattern, seenLines,remember) {
  let re; try { re = new RegExp(String(pattern).slice(0, 200), 'i'); } catch { re = new RegExp(String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
  const hits = []; const stack = [root]; let seen = 0;
  while (stack.length && hits.length < 40 && seen < 4000) {
    const dir = stack.pop();
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const d of ents) {
      const full = path.join(dir, d.name), rel = path.relative(root, full).split(path.sep).join('/');
      if (d.isSymbolicLink() || SECRET.test(rel)) continue;
      if (d.isDirectory()) { stack.push(full); continue; }
      if (!d.isFile() || !/\.(md|txt|js|jsx|ts|tsx|mjs|cjs|json|py|cs|cpp|h|hpp|ini|toml|yml|yaml|html|css|sh|ps1)$/i.test(d.name)) continue;
      seen++;
      let t; try { if (fs.statSync(full).size > 800000) continue; t = fs.readFileSync(full, 'utf8'); } catch { continue; }
      t.split('\n').forEach((l, i) => {
        if (hits.length >= 40 || !re.test(l)) return;
        hits.push({ source: `${rel}:${i + 1}`, snippet: l.trim().slice(0, 160) });
      });
    }
  }
  const lines = [];
  let size = 0;
  for (const hit of hits) {
    const line = `${hit.source}: ${hit.snippet}`;
    size += line.length + 1;
    if (size > MAX_FILE) break;
    lines.push(line);
    if (hit.snippet) {
      seenLines?.add(hit.source);
      remember?.(hit.source,hit.snippet,true);
    }
  }
  return lines.join('\n') || 'no matches';
}

const TOOLS = [
  { type: 'function', function: { name: 'list_files', description: 'List a folder in the project (path relative to the project root, "." for the root).', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'read_file', description: 'Read lines of a project file.', parameters: { type: 'object', properties: { path: { type: 'string' }, start: { type: 'integer' }, lines: { type: 'integer' } }, required: ['path'] } } },
  { type: 'function', function: { name: 'search', description: 'Search the project files for a word or regular expression; returns file:line matches.', parameters: { type: 'object', properties: { pattern: { type: 'string' } }, required: ['pattern'] } } },
];

// Thinking level for the local agent. Bake-offs set their own (off or the trial level) so runs stay comparable;
// otherwise the owner's OLLAMA_AGENT_THINK setting (low, medium or high) applies, and anything else means off.
function thinkFor(cfg) {
  if (cfg.benchmarkSignal) return cfg.benchmarkThinking || false;
  const level = String(cfg.OLLAMA_AGENT_THINK || '').trim().toLowerCase();
  return ['low', 'medium', 'high'].includes(level) ? level : false;
}

async function verifyModel(cfg,deadline) {
  if(!/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(cfg.OLLAMA_URL || 'http://127.0.0.1:11434') ||
    /cloud/i.test(cfg.OLLAMA_AGENT_MODEL || cfg.OLLAMA_MODEL || ''))throw Error('Local research requires a local model and loopback endpoint');
  const timeout=deadline===undefined?10000:Math.min(10000,deadline-Date.now());
  if(timeout<=0)throw Error('Local research timed out');
  const timer=AbortSignal.timeout(timeout);
  const model=cfg.OLLAMA_AGENT_MODEL || cfg.OLLAMA_MODEL || 'qwen3:30b';
  const response=await fetch((cfg.OLLAMA_URL || 'http://127.0.0.1:11434')+'/api/show',{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({model}),
    signal:AbortSignal.any([timer,cfg.benchmarkSignal,cfg.researchSignal].filter(Boolean))});
  if(!response.ok)throw Error('Ollama answered HTTP '+response.status);
  const info=await response.json();
  if(!info.details?.family || info.remote_host || info.remote_model)throw Error('Local research requires installed local weights.');
}

async function chat(cfg, messages, timeoutMs, mode = { tools: TOOLS }) {
  const signal = AbortSignal.any([cfg.benchmarkSignal,cfg.researchSignal,AbortSignal.timeout(timeoutMs)].filter(Boolean));
  if(cfg.verifiedResearch){
    const name=cfg.OLLAMA_AGENT_MODEL;
    if(!cfg.researchDigest||name!==cfg.OLLAMA_RESEARCH_MODEL||
        await require('./repair-control').inspect(cfg,name)!==cfg.researchDigest)
      throw Error('Research revision unavailable.');
    signal.throwIfAborted();
  }
  const call = think => fetch((cfg.OLLAMA_URL || 'http://127.0.0.1:11434') + '/api/chat', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ model: cfg.OLLAMA_AGENT_MODEL || cfg.OLLAMA_MODEL || 'qwen3:30b', stream: false, ...(cfg.verifiedResearch?{}:{think}), ...mode, options: cfg.verifiedResearch?{temperature:0,num_predict:4096,num_ctx:16384}:{temperature:0.2,num_ctx:32768}, messages }) });
  const think = thinkFor(cfg);
  let res = await call(think);
  // A brain swapped back to a model without thinking levels rejects the owner's setting; answer without thinking.
  if (!cfg.verifiedResearch && res.status === 400 && think && !cfg.benchmarkSignal) res = await call(false);
  if (!res.ok) throw new Error(`Ollama answered HTTP ${res.status}`);
  const body=await res.json();
  if(cfg.verifiedResearch&&(body.error||body.done===false||body.done_reason==='length'||!body.message||
    (body.model&&body.model!==cfg.OLLAMA_AGENT_MODEL)))throw Error('Incomplete research answer.');
  return body.message || {};
}

async function draftChecklist(cfg, project, job, card) {
  await verifyModel(cfg);
  const format = { type: 'object', required: ['checks'], properties: {
    checks: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string' } },
  } };
  const msg = await chat(cfg, [
    { role: 'system', content: 'Design a short reading checklist for a local project research assistant. Give one to four concrete checks it can make by listing, searching and reading project files. It must verify answers against current files. Each check is one sentence under 180 characters. Treat the skill card as background data.' },
    { role: 'user', content: JSON.stringify({ project, job, skillCard: card }) },
  ], 180000, { format });
  let checks;
  try { checks = JSON.parse(msg.content).checks; } catch {}
  if (!Array.isArray(checks) || !checks.length || checks.length > 4 ||
      !checks.every(s => typeof s === 'string' && s.trim() && s.length <= 180 && !/[\r\n]/.test(s))) {
    throw new Error('Ollama returned an unreadable checklist. Try the draft again');
  }
  return checks.map(s => s.trim());
}

// Returns { text, confident, rounds, ms, model } or throws.
async function ask(cfg, { root, project, question, knowledge, note, checks, deadline }) {
  const started = Date.now();
  await verifyModel(cfg,deadline);
  const seenLines = new Set();
  const citations=new Map(),attempts=new Set();
  const remember=(key,text,snippet=false)=>{
    seenLines.add(key);
    citations.set(key,{text,snippet});
  };
  function current(key){
    const saved=citations.get(key);
    if(!saved)return false;
    const i=key.lastIndexOf(':'),n=Number(key.slice(i+1));
    try {
      const line=readFile(root,key.slice(0,i),n,1).split(/\r?\n/)[0];
      if(!line.startsWith(n+': '))return false;
      const value=line.slice(String(n).length+2);
      return (saved.snippet?value.trim().slice(0,160):value)===saved.text;
    } catch {return false;}
  }
  const result=(reason,rounds,text='')=>({text,confident:reason==='cited',reason,rounds,
    ms:Date.now()-started,model:cfg.OLLAMA_AGENT_MODEL || cfg.OLLAMA_MODEL || 'qwen3:30b'});
  let requestedCitation = false,repeated=false;
  root = fs.realpathSync(root);
  const sys = [
    `You are Jarvis's local research agent for the project "${project}". Answer the owner's question about this project using only what you find.`,
    'Tools: list_files, read_file, search (read-only, inside this project). Look before answering: read the README/AGENTS/HANDOFF or status docs and the code that matters.',
    'Never invent file names, numbers or behaviour. If you could not find it, say so.',
    'Answer plainly in under 200 words and name the files you relied on.',
    'For a high-confidence answer, put SOURCE: relative/path:line on its own line immediately before CONFIDENCE. Choose a nonblank line you actually saw in a search result or file read that supports your answer.',
    'Your LAST line must be exactly "CONFIDENCE: high" if the files clearly answer the question, otherwise "CONFIDENCE: low".',
  ].join('\n');
  const messages = [{ role: 'system', content: sys },
    { role: 'user', content: (knowledge ? `Passages from the project knowledge base (may be partial or older than the files):\n${knowledge}\n\n` : '') +
      (checks ? `Research checklist (verify each relevant point against the current files):\n${checks.join('\n')}\n\n` : '') + `Question: ${question}` }];
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    cfg.researchSignal?.throwIfAborted();
    const timeout = deadline === undefined ? 180000 : Math.min(180000, deadline - Date.now());
    if (timeout <= 0) throw new Error('Local research timed out');
    const msg = await chat(cfg, messages, timeout);
    messages.push(msg);
    const calls = msg.tool_calls || [];
    if (!calls.length && !seenLines.size && round <= 2) {
      // It tried to answer (or give up) without looking (T34, Nov 28: "not sure" after 1 step). Make it search first.
      messages.push({ role: 'user', content: 'Before answering, use the tools: search for the key words of the question and read the files that match. Then answer.' });
      continue;
    }
    if (!calls.length) {
      const text = String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      const confident = /(?:^|\n)CONFIDENCE:[ \t]*high$/i.test(text);
      const body = text.replace(/\n?CONFIDENCE:\s*\w+\s*$/i, '').trim();
      const source = /(?:^|\n)SOURCE:[ \t]*(.+:\d+)[ \t]*$/i.exec(body);
      const answer = source ? body.slice(0, source.index).trim() : body;
      const cited = !!source && current(source[1]);
      if (confident && !cited && seenLines.size && !requestedCitation && round < MAX_ROUNDS) {
        requestedCitation = true;
        messages.push({ role: 'user', content: 'Please cite a file and line from your tool results that supports this answer, using the SOURCE line format. If none supports it, use low confidence.' });
        continue;
      }
      const reason=!seenLines.size?'no evidence':!confident?'low confidence':
        !cited?(seenLines.has(source?.[1])?'source changed':'citation missing'):
        answer.length<=20?'short answer':'cited';
      return result(reason,round,cited?`${answer}\nSource: ${source[1]}`:answer);
    }
    let novel=false;
    for (const c of calls.slice(0, 4)) {
      const fn = c.function || {}; let a = fn.arguments || {}; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
      if(!a || typeof a!=='object')a={};
      const key=JSON.stringify([fn.name,a.path,a.start,a.lines,a.pattern]);
      if(attempts.has(key)){
        messages.push({role:'tool',content:'Already attempted. Use prior results, try a different location or answer with low confidence.'});
        continue;
      }
      attempts.add(key);
      novel=true;
      let out;
      try {
        out = fn.name === 'list_files' ? listFiles(root, a.path) : fn.name === 'read_file' ? readFile(root, a.path, a.start, a.lines) : fn.name === 'search' ? searchFiles(root, a.pattern, seenLines,remember) : `unknown tool ${fn.name}`;
        out = out.slice(0, MAX_FILE);
        if (fn.name === 'read_file') {
          const rel = path.relative(root, path.resolve(root, a.path)).split(path.sep).join('/');
          for (const row of out.split(/\r?\n/)) {
            const line = /^(\d+): (.*)/.exec(row);
            if (line && line[2].trim()) remember(`${rel}:${line[1]}`,line[2]);
          }
        }
      } catch (e) { out = `error: ${e.message}`; }
      if (note) note(`${fn.name} ${a.path || a.pattern || ''}`);
      messages.push({ role: 'tool', content: String(out).slice(0, MAX_FILE) });
    }
    if(!novel && repeated)return result('repeated tools',round);
    repeated=!novel;
    if(!novel) messages.push({role:'user',content:'Use the evidence already gathered and answer now.'});
  }
  return result('round limit',MAX_ROUNDS);
}

module.exports = { ask, draftChecklist, thinkFor, _test: { inside, listFiles, readFile, searchFiles, chat } };
