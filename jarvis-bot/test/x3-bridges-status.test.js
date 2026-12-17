'use strict';
require('./isolate-home');
// Owner, Dec 7: `x3 status` and `bridges status` (the founder review queue). Both read-only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');

test('x3 status: running, uptime, version, recent errors only, masked', () => {
  const x = require('../x3-status');
  assert.equal(x.etimeMs('01:02'), 62000);
  assert.equal(x.etimeMs('2-03:00:00'), (2 * 24 + 3) * 3600e3);
  const now = Date.parse('2026-12-07T16:00:00Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'x3s-')), repo = path.join(dir, 'repo'); fs.mkdirSync(repo);
  const log = path.join(dir, 'x3-bot.log');
  fs.writeFileSync(log, ['2026-12-05T09:00:00-0500 ERROR old.thing too old to show',
    '2026-12-07T09:00:00-0500 INFO discord.client connected',
    '2026-12-07T10:15:00-0500 ERROR src.cogs.schedule could not post: token=abcd1234efgh5678ijkl9012',
    'Traceback (most recent call last):', '2026-12-07T10:20:00-0500 CRITICAL src.bot gave up'].join('\n'));
  const exec = (bin, args) => bin.endsWith('launchctl') ? 'state = running\n\truns = 3\n\tpid = 4242\n\tlast exit code = 1\n'
    : bin.endsWith('/ps') ? ' 01:00:00\n' : bin.endsWith('git') ? 'abc1234 Add PT reminders (2 days ago)\n' : '';
  const r = x.collect({ repo, log, outLog: path.join(dir, 'none'), exec, now });
  assert.equal(r.running, true); assert.equal(r.pid, '4242'); assert.equal(r.uptimeMs, 3600e3);
  assert.equal(r.errors.length, 2);
  const text = x.format(r);
  assert.match(text, /Running for 1 h \(restarted 2 times/);
  assert.match(text, /abc1234 Add PT reminders/);
  assert.match(text, /2 errors in the last 24 h/);
  assert.ok(!text.includes('abcd1234efgh5678ijkl9012'), 'secrets in log lines are masked');
  assert.ok(!text.includes('too old'));

  const down = x.collect({ repo, log: path.join(dir, 'none'), outLog: log, exec: () => '', now });
  assert.equal(down.running, false);
  assert.match(x.format(down), /Not running \(its start-at-boot service is not loaded\)/);
  assert.match(x.format(x.collect({ repo: path.join(dir, 'missing'), exec: () => '' })), /not installed/);
});

test('bridges status: waiting, merged (also squash), deleted, planned, stuck', async () => {
  const b = require('../bridges-status');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brs-'));
  const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  const origin = path.join(dir, 'origin.git'), work = path.join(dir, 'work'), jarvis = path.join(dir, 'bridges-app');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['clone', '-q', origin, work]); g(work, 'checkout', '-q', '-b', 'main');
  fs.writeFileSync(path.join(work, 'a.txt'), 'a\n'); g(work, 'add', '.'); g(work, 'commit', '-q', '-m', 'init'); g(work, 'push', '-q', 'origin', 'main');
  const branch = (id, file) => { g(work, 'checkout', '-q', '-b', `jarvis/${id}`, 'main'); fs.writeFileSync(path.join(work, file), id + '\n'); g(work, 'add', '.'); g(work, 'commit', '-q', '-m', id); g(work, 'push', '-q', 'origin', `jarvis/${id}`); const s = g(work, 'rev-parse', 'HEAD'); g(work, 'checkout', '-q', 'main'); return s; };
  const s1 = branch('T1', 'one.txt'), s2 = branch('T2', 'two.txt'), s3 = branch('T3', 'three.txt'), s4 = branch('T4', 'four.txt');
  g(work, 'merge', '-q', '--no-ff', '-m', 'merge T1', 'jarvis/T1');                       // T1: normal merge
  g(work, 'merge', '-q', '--squash', 'jarvis/T2'); g(work, 'commit', '-q', '-m', 'squash T2'); // T2: squash merge
  g(work, 'push', '-q', 'origin', 'main', ':jarvis/T2', ':jarvis/T3');                  // T3: deleted, never merged
  execFileSync('git', ['clone', '-q', origin, jarvis]);
  const now = Date.parse('2026-12-07T16:00:00Z');
  const rows = [
    { id: 'T1', status: 'pushed', request: 'one', commit: s1 }, { id: 'T2', status: 'pushed', request: 'two', commit: s2 },
    { id: 'T3', status: 'pushed', request: 'three', commit: s3 }, { id: 'T4', status: 'pushed', request: 'Add the intake form\nmore', commit: s4, created: '2026-12-05T16:00:00Z' },
    { id: 'T5', status: 'planned', request: 'plan five' }, { id: 'T6', status: 'failed', request: 'six' }, { id: 'T7', status: 'merged', request: 'seven' }];
  const q = await b.queue({ rows, repo: jarvis, now });
  assert.equal(q.fetchError, null);
  assert.deepEqual(q.waiting.map(x => x.id), ['T4']);
  assert.deepEqual(q.merged.map(x => x.id), ['T1', 'T2', 'T7']);
  assert.deepEqual(q.closed.map(x => x.id), ['T3']);
  assert.deepEqual(q.planned.map(x => x.id), ['T5']); assert.deepEqual(q.stuck.map(x => x.id), ['T6']);
  const text = b.format(q);
  assert.match(text, /Waiting for a founder to review on GitHub \(1\):\n- \*\*T4\*\* Add the intake form \(2 days ago\) · branch `jarvis\/T4`/);
  assert.ok(!/more/.test(text));

  // Weekly founder digest: this week's changes on main (merges skipped), the queue, plans, stuck.
  const dg = await b.digest({ rows, repo: jarvis, now: Date.now() });
  assert.match(dg, /\*\*Bridges weekly update\*\*/);
  assert.match(dg, /Changed in the app this week\*\* \(3 changes on main\):/); // init, T1, squash T2
  assert.match(dg, /- squash T2 \(t, `[0-9a-f]+`\)/);
  assert.ok(!/merge T1/.test(dg), 'merge commits are left out');
  assert.match(dg, /Waiting for a founder to review\*\* \(1\):\n- \*\*T4\*\* Add the intake form/);
  assert.match(dg, /Plans waiting for `go`\*\* \(1\):\n- \*\*T5\*\* plan five/);
  assert.match(dg, /\*\*Stuck\*\*[^\n]*\n- \*\*T6\*\* six/);
  const old = await b.digest({ rows: [], repo: jarvis, now: Date.now() + 30 * 864e5 });
  assert.match(old, /nothing new on main/); assert.match(old, /Waiting for review:\*\* nothing/);

  // Can't reach GitHub: say so, and don't call branches deleted.
  const q2 = await b.queue({ rows: [{ id: 'T3', status: 'pushed', request: 'three', commit: s3 }], repo: path.join(dir, 'nope'), now });
  assert.ok(q2.fetchError); assert.deepEqual(q2.closed, []); assert.deepEqual(q2.waiting.map(x => x.id), ['T3']);

  // Rows come from founder channels and the owner's own Bridges tasks, nothing else.
  const file = path.join(dir, 'tasks.json');
  fs.writeFileSync(file, JSON.stringify({ T8: { id: 'T8', repo: 'bridges-app', status: 'pushed', request: 'r', commit: 'x' }, T9: { id: 'T9', repo: 'x3-discord-admin-ai', status: 'pushed', request: 'r' } }));
  const got = b.rowsFrom([{ id: 'T10', repo: 'bridges-app', status: 'done', pushed: '2026-12-06T00:00:00Z', request: 'o' }, { id: 'T11', repo: 'bridges-app', merged: 'x', status: 'done', request: 'm' }, { id: 'T12', repo: 'lax-sixes', status: 'done', request: 's' }], file);
  assert.deepEqual(got.map(r => `${r.id}:${r.status}`), ['T8:pushed', 'T10:pushed', 'T11:merged']);
});
