'use strict';
// Task archive (owner, Dec 17: "archive and delete after like 30 days"). The first ~85 tasks were mostly test runs
// while Jarvis was being built, so the owner starts a fresh task list without continuing their work.
// - `tasks reset` archives every task record (and stray restore files beside tasks.json) into
//   ~/hub/tasks/archive/<date>/, checks the copy, writes a lessons note the knowledge base keeps for good, and only
//   then empties the list. Numbering continues, so old branch names never clash with new tasks.
// - 30 days later the archive and its task copies are deleted automatically and HQ is told. `keep tasks archive`
//   cancels that. Nothing is deleted on the day of the reset.
// The lessons note holds counts and recorded failure reasons only: no request text, and nothing from Bridges or X3
// tasks beyond their counts (their learning stays in its own space).
const fs = require('fs'), path = require('path');
const DAY = 86400000, KEEP_DAYS = 30;
const STRAY = /^tasks\.(?:backup|damaged)-[\w-]+\.json$|^tasks\.json\.refused-\d+$/;
const PRIVATE = new Set(['bridges-app', 'x3-discord-admin-ai']);
const META = 'archive.json', RECORDS = 'tasks.json';

const day = ms => new Date(ms).toISOString().slice(0, 10);
const nice = ms => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const count = (list, key) => Object.entries(list.reduce((m, t) => { const k = key(t); m[k] = (m[k] || 0) + 1; return m; }, {}))
  .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
const reason = t => {
  const r = String(t.error || '').replace(/\s+/g, ' ').replace(/\bT\d+\b/g, 'T#').replace(/\d+/g, '#').trim();
  return r.length > 90 ? r.slice(0, 90).replace(/\s*\S*$/, '').replace(/[\s(·,;:-]+$/, '') + ' …' : r;
};

function summary(state) {
  const tasks = Object.values(state.tasks || {});
  const dates = tasks.map(t => Date.parse(t.created || '')).filter(Number.isFinite).sort((a, b) => a - b);
  const stopped = tasks.filter(t => ['failed', 'interrupted', 'cancelled'].includes(t.status) && !PRIVATE.has(t.repo));
  return {
    count: tasks.length, through: (Number(state.next) || 1) - 1,
    status: count(tasks, t => t.status || 'unknown'), project: count(tasks, t => t.repo || 'unknown'),
    agent: count(tasks, t => t.agent || 'claude'),
    merged: tasks.filter(t => t.merged).length,
    waiting: tasks.filter(t => t.status === 'planned' && !t.dismissed).length,
    reasons: count(stopped, t => reason(t) || '(no reason recorded)'),
    from: dates.length ? day(dates[0]) : null, to: dates.length ? day(dates.at(-1)) : null,
  };
}
const list = pairs => pairs.map(([k, n]) => `${k} ${n}`).join(', ');

// What the owner sees before confirming.
function preview(state, { stateDir, workDir, now = Date.now() }) {
  const s = summary(state);
  const copies = Object.keys(state.tasks || {}).filter(id => fs.existsSync(path.join(workDir, id)));
  let strays = []; try { strays = fs.readdirSync(stateDir).filter(f => STRAY.test(f)); } catch {}
  return { ...s, copies, strays, deleteOn: now + KEEP_DAYS * DAY };
}

// The note the knowledge base keeps after the records are gone.
function lessons(state, { now = Date.now() } = {}) {
  const s = summary(state);
  return [`# Task lessons: T1-T${s.through} (archived ${nice(now)}, ${new Date(now).getFullYear()})`, '',
    `The owner reset Jarvis's task list on ${day(now)}. These tasks were mostly test runs while Jarvis was being built, ` +
    'so their work is not continued. The full records were archived; this note is what Jarvis keeps.', '',
    '## What happened', '',
    `- ${s.count} tasks from ${s.from || '?'} to ${s.to || '?'}.`,
    `- Outcome: ${list(s.status)}.`,
    `- Merged into main: ${s.merged}. Plans that waited for a decision and were never approved or declined: ${s.waiting}.`,
    `- Projects: ${list(s.project)}.`,
    `- Agents: ${list(s.agent)}.`, '',
    '## Why tasks stopped (as recorded)', '',
    ...(s.reasons.length ? s.reasons.map(([r, n]) => `- ${n} x ${r}`) : ['- None recorded.']), '',
    'Most stops came from the setup around the agents (an agent waiting for input, a tool missing on a machine, ' +
    'timeouts, usage limits), not from the work itself. A plan left waiting also never teaches Jarvis anything: ' +
    'approve or decline it.', ''].join('\n');
}

// Archive every task record; returns the archive. Throws (and changes nothing) unless the copy reads back whole.
function write(state, { stateDir, now = Date.now(), keep = false }) {
  const root = path.join(stateDir, 'archive');
  let dir = path.join(root, day(now));
  for (let i = 2; fs.existsSync(dir); i++) dir = path.join(root, day(now) + '-' + i);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const ids = Object.keys(state.tasks || {}).sort();
  const records = path.join(dir, RECORDS);
  fs.writeFileSync(records, JSON.stringify(state, null, 2), { mode: 0o600 });
  const back = JSON.parse(fs.readFileSync(records, 'utf8'));
  if (JSON.stringify(Object.keys(back.tasks || {}).sort()) !== JSON.stringify(ids)) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw Error('The archive copy did not read back whole, so nothing was changed.');
  }
  const meta = { archivedAt: new Date(now).toISOString(), deleteAfter: new Date(now + KEEP_DAYS * DAY).toISOString(),
    through: (Number(state.next) || 1) - 1, count: ids.length, ids, keep, strays: [], left: 0 };
  for (const f of fs.readdirSync(stateDir).filter(f => STRAY.test(f))) {
    if (keep) { meta.left++; continue; }
    try {
      fs.renameSync(path.join(stateDir, f), path.join(dir, f));
      meta.strays.push(f);
    } catch (e) {
      if (!['EACCES','EPERM','EROFS'].includes(e.code)) throw e;
      meta.left++;
    }
  }
  fs.writeFileSync(path.join(dir, META), JSON.stringify(meta, null, 2), { mode: 0o600 });
  return { dir, ...meta };
}

// True when an archive holds every task in `previous` (lets save() accept the deliberate drop).
function holds(dir, previous) {
  try {
    const kept = JSON.parse(fs.readFileSync(path.join(dir, RECORDS), 'utf8')).tasks || {};
    return Object.keys(previous?.tasks || {}).every(id => Object.hasOwn(kept, id));
  } catch { return false; }
}

function all(stateDir) {
  const root = path.join(stateDir, 'archive');
  let names = []; try { names = fs.readdirSync(root); } catch {}
  return names.sort().flatMap(n => {
    try { return [{ dir: path.join(root, n), ...JSON.parse(fs.readFileSync(path.join(root, n, META), 'utf8')) }]; } catch { return []; }
  });
}
const due = (stateDir, now = Date.now()) => all(stateDir).filter(a => !a.keep && Date.parse(a.deleteAfter) <= now);
function records(a) { try { return Object.values(JSON.parse(fs.readFileSync(path.join(a.dir, RECORDS), 'utf8')).tasks || {}); } catch { return []; } }
function update(a, change) {
  const { dir, ...meta } = a;
  fs.writeFileSync(path.join(dir, META), JSON.stringify({ ...meta, ...change }, null, 2), { mode: 0o600 });
}
function keep(stateDir) { const open = all(stateDir).filter(a => !a.keep); for (const a of open) update(a, { keep: true }); return open.length; }
function remove(a) { fs.rmSync(a.dir, { recursive: true, force: true }); }

function describe(stateDir) {
  const a = all(stateDir);
  if (!a.length) return 'No task archives.';
  return ['**Task archives**', ...a.map(x => `- ${path.basename(x.dir)}: ${x.count} tasks (T1-T${x.through}) · ` +
    (x.keep ? 'kept (no automatic delete)' : `deleted automatically on ${nice(Date.parse(x.deleteAfter))}`)),
  a.some(x => !x.keep) ? '`keep tasks archive` stops the automatic delete.' : ''].filter(Boolean).join('\n');
}

module.exports = { KEEP_DAYS, summary, preview, lessons, write, holds, all, due, records, update, keep, remove, describe, nice, list };
