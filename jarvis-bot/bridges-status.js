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
  if (q.fetchError) out.push("(Couldn't reach GitHub just now. Results may be out of date.)");
  out.push(q.waiting.length ? `Waiting for a founder to review on GitHub (${q.waiting.length}):` : 'Nothing waiting for founder review.');
  out.push(...q.waiting.map(x => ln(x, ` · branch \`jarvis/${x.id}\``)));
  if (q.merged.length) out.push(`Merged into main (${q.merged.length}): ${q.merged.slice(-8).map(x => x.id).join(', ')}`);
  if (q.closed.length) out.push(`Branch deleted without merging (${q.closed.length}): ${q.closed.slice(-8).map(x => x.id).join(', ')}`);
  if (q.planned.length) out.push(`Plans waiting for \`go\` (${q.planned.length}):`, ...q.planned.map(x => ln(x)));
  if (q.stuck.length) out.push(`Stuck (failed or interrupted, \`retry\` or \`cancel\`) (${q.stuck.length}):`, ...q.stuck.map(x => ln(x)));
  if (owner) out.push('Founders merge on GitHub; Jarvis never merges Bridges.');
  return mask(out.join('\n'));
}

// Founder-channel tasks (channel-work.js keeps them) plus the owner's own Bridges tasks.
function rowsFrom(ownerTasks = [], file = CHANNEL_TASKS, shared = false, channel) {
  let ch = {}; try { ch = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const fromChannels = Object.values(ch).filter(t => t.repo === 'bridges-app' &&
    (!shared || (channel && t.channel===channel && t.profile==='bridges-founders')))
    .map(t => ({ id: t.id, status: t.status, request: t.request, commit: t.commit, created: t.created, by: 'founder channel' }));
  const fromOwner = ownerTasks.filter(t => t.repo === 'bridges-app' && (!shared || t.pushed))
    .map(t => ({ id: t.id, status: t.merged ? 'merged' : t.pushed ? 'pushed' : t.status, request: shared ? 'Owner branch for review' : t.request, created: t.pushed || t.created, by: 'owner' }));
  return [...fromChannels, ...fromOwner].sort((a, b) => +a.id.slice(1) - +b.id.slice(1));
}

// Weekly founder digest (owner, Dec 7): posted in the founders' channel. What changed in the app on main this week,
// what waits for a founder, plans waiting for go, and anything stuck. Facts only, from git and the task list.
let mask = s => s; try { mask = require('./training').mask; } catch {}
async function digest({ rows, repo = REPO, git = gitRun, now = Date.now(), days = 7 }) {
  const q = await queue({ rows, repo, git, now });
  const since = new Date(now - days * 864e5).toISOString();
  let commits = [];
  try {
    commits = (await git(repo, ['log', 'refs/remotes/origin/main', `--since=${since}`, '--no-merges', '--format=%h%x09%an%x09%s', '-n', '25']))
      .trim().split('\n').filter(Boolean).map(l => { const [h, who, ...s] = l.split('\t'); return { h, who, s: s.join(' ').slice(0, 100) }; });
  } catch {}
  const recent = x => x.age != null && x.age <= 2 * days * 864e5; // age = when the task started, so a wider window
  const out = [`**Bridges weekly update** (${new Date(now - days * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })} to ${new Date(now).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' })})`];
  if (q.fetchError) out.push(`(Couldn't reach GitHub, so this may be out of date.)`);
  out.push(commits.length ? `**Changed in the app this week** (${commits.length} change${commits.length === 1 ? '' : 's'} on main):` : '**Changed in the app this week:** nothing new on main.');
  out.push(...commits.slice(0, 12).map(c => `- ${c.s} (${c.who}, \`${c.h}\`)`));
  if (commits.length > 12) out.push(`- and ${commits.length - 12} more`);
  out.push(q.waiting.length ? `**Waiting for a founder to review** (${q.waiting.length}):` : '**Waiting for review:** nothing.');
  out.push(...q.waiting.map(x => `- **${x.id}** ${x.request}${x.age != null ? ` (${Math.round(x.age / 864e5)} d)` : ''} · branch \`jarvis/${x.id}\``));
  const merged = q.merged.filter(recent);
  if (merged.length) out.push(`**Recently merged Jarvis work:** ${merged.map(x => x.id).join(', ')}`);
  if (q.planned.length) out.push(`**Plans waiting for \`go\`** (${q.planned.length}):`, ...q.planned.map(x => `- **${x.id}** ${x.request}`));
  if (q.stuck.length) out.push(`**Stuck** (\`retry\` or \`cancel\`):`, ...q.stuck.map(x => `- **${x.id}** ${x.request}`));
  out.push('`status` here shows the live queue any time.');
  return mask(out.join('\n'));
}

module.exports = { queue, format, rowsFrom, digest };
