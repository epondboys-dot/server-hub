'use strict';
// `bridges status` (owner, Dec 7): the founder review queue. Which jarvis/T<n> branches wait for a founder, which got
// merged, which branches were closed without merging, and which tasks are stuck. Read-only: it fetches the Bridges repo
// with the existing deploy key and never pushes, merges or touches main. Founders merge on GitHub; that does not change.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const HOME = process.env.HOME || '/Users/jarvis';
const REPO = path.join(HOME, 'projects', 'bridges-app');
const CHANNEL_TASKS = path.join(HOME, 'hub', 'channel-tasks', 'tasks.json');
// Async on purpose: a slow GitHub fetch must not freeze Jarvis's Discord connection.
const gitRun = (repo, args) => new Promise((resolve, reject) => execFile('git', ['-C', repo, ...args], { encoding: 'utf8', timeout: 60000,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out, err) => e ? reject(new Error((err || e.message || '').trim())) : resolve(out)));

function ago(ms) { const h = Math.round(ms / 3600e3); return h < 48 ? `${Math.max(h, 0)} h` : `${Math.round(h / 24)} days`; }

// rows: [{ id, status, request, commit?, created?, at?, by? }] from founder channels and from the owner's own tasks.
async function queue({ rows, repo = REPO, git = gitRun, now = Date.now(), fetch = true }) {
  const q = { waiting: [], merged: [], closed: [], planned: [], stuck: [], fetchError: null };
  if (fetch) {
    try { await git(repo, ['fetch', '-q', '--prune', 'origin', '+refs/heads/main:refs/remotes/origin/main', '+refs/heads/jarvis/*:refs/remotes/origin/jarvis/*']); }
    catch (e) { q.fetchError = String(e.message || e).split('\n')[0].slice(0, 160); }
  }
  const tip = async id => { try { return (await git(repo, ['rev-parse', '--verify', '-q', `refs/remotes/origin/jarvis/${id}`])).trim() || null; } catch { return null; } };
  const onMain = async sha => {
    try { await git(repo, ['merge-base', '--is-ancestor', sha, 'refs/remotes/origin/main']); return true; } catch {}
    // Squash or rebase merges land as a different commit with the same changes: `git cherry` marks those with "-".
    try { const c = (await git(repo, ['cherry', 'refs/remotes/origin/main', sha])).trim().split('\n').filter(Boolean); return c.length > 0 && c.every(l => l.startsWith('-')); } catch { return false; }
  };
  for (const r of rows) {
    if (!/^T\d+$/.test(r.id || '')) continue;
    const when = r.at || r.created, age = when ? now - Date.parse(when) : NaN;
    const item = { id: r.id, request: String(r.request || '').split('\n')[0].slice(0, 90), age: Number.isFinite(age) ? age : null, by: r.by || null };
    if (r.status === 'merged') q.merged.push(item);
    else if (r.status === 'pushed') {
      const remote = await tip(r.id), sha = remote || r.commit;
      if (sha && await onMain(sha)) q.merged.push(item);
      else if (!remote && !q.fetchError) q.closed.push(item);
      else q.waiting.push(item);
    } else if (r.status === 'planned') q.planned.push(item);
    else if (['failed', 'interrupted'].includes(r.status)) q.stuck.push(item);
  }
  return q;
}

function format(q, { owner = false } = {}) {
  const ln = (x, extra = '') => `- **${x.id}** ${x.request}${x.age != null ? ` (${ago(x.age)} ago)` : ''}${extra}`;
  const out = ['**Bridges review queue**'];
  if (q.fetchError) out.push(`(Couldn't reach GitHub just now, so this is from the last fetch: ${q.fetchError})`);
  out.push(q.waiting.length ? `Waiting for a founder to review on GitHub (${q.waiting.length}):` : 'Nothing waiting for founder review.');
  out.push(...q.waiting.map(x => ln(x, ` · branch \`jarvis/${x.id}\``)));
  if (q.merged.length) out.push(`Merged into main (${q.merged.length}): ${q.merged.slice(-8).map(x => x.id).join(', ')}`);
  if (q.closed.length) out.push(`Branch deleted without merging (${q.closed.length}): ${q.closed.slice(-8).map(x => x.id).join(', ')}`);
  if (q.planned.length) out.push(`Plans waiting for \`go\` (${q.planned.length}):`, ...q.planned.map(x => ln(x)));
  if (q.stuck.length) out.push(`Stuck (failed or interrupted, \`retry\` or \`cancel\`) (${q.stuck.length}):`, ...q.stuck.map(x => ln(x)));
  if (owner) out.push('Founders merge on GitHub; Jarvis never merges Bridges.');
  return out.join('\n');
}

// Founder-channel tasks (channel-work.js keeps them) plus the owner's own Bridges tasks.
function rowsFrom(ownerTasks = [], file = CHANNEL_TASKS) {
  let ch = {}; try { ch = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const fromChannels = Object.values(ch).filter(t => t.repo === 'bridges-app')
    .map(t => ({ id: t.id, status: t.status, request: t.request, commit: t.commit, created: t.created, by: 'founder channel' }));
  const fromOwner = ownerTasks.filter(t => t.repo === 'bridges-app')
    .map(t => ({ id: t.id, status: t.merged ? 'merged' : t.pushed ? 'pushed' : t.status, request: t.request, created: t.pushed || t.created, by: 'owner' }));
  return [...fromChannels, ...fromOwner].sort((a, b) => +a.id.slice(1) - +b.id.slice(1));
}

module.exports = { queue, format, rowsFrom };
