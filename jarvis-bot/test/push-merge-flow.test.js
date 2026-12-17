'use strict';
require('./isolate-home');
// Dec 15 (owner): "Push the branch. And update" became a version check plus a new paid Hub plan (T79), and the first
// `confirm merge T78` always stopped at "No GitHub Actions results yet" because that confirm opens the PR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-pushmerge-'));
process.env.HOME = process.env.USERPROFILE = home;
const tasks = require('../tasks');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const now = () => new Date().toISOString();
const hooks = tasks._test.hooks;

function converse(text) {
  const answers = [];
  return tasks.converse(text, 'owner', {}, s => answers.push(s), { ownerProfile: true, channel: 'hq' }).then(() => answers);
}

test('"push the branch" pushes the one finished branch here and explains what update needs', async t => {
  const state = tasks._test.state();
  state.tasks = {
    T78: { id: 'T78', n: 78, repo: 'server-hub', profile: 'owner', channel: 'hq', status: 'done', created: now(), request: 'Fix the hub update', summary: 'Changed: logs exits' },
    T79: { id: 'T79', n: 79, repo: 'server-hub', profile: 'owner', channel: 'hq', status: 'done', created: now(), request: 'Push the branch', empty: true, summary: 'Changed nothing: needs no code change' },
  };
  const received = [];
  hooks.handle = async cmd => received.push(cmd);
  t.after(() => { hooks.handle = null; });
  const answers = await converse('Push the branch. And update');
  assert.deepEqual(received, ['push T78']);
  assert.match(answers.at(-1), /merge first: `merge T78`, then `confirm merge T78`, then `update`/);
  state.tasks.T78.pushed = now();
  received.length = 0;
  assert.match((await converse('push it'))[0], /No finished branch is waiting/);
  assert.deepEqual(received, []);
});

test('several finished branches: ask which one', async t => {
  const state = tasks._test.state();
  const done = (n, repo) => ({ id: 'T' + n, n, repo, profile: 'owner', channel: 'hq', status: 'done', created: now(), request: 'work ' + n, summary: 'Changed: x' });
  state.tasks = { T80: done(80, 'server-hub'), T81: done(81, 'retro-game-platform') };
  const received = [];
  hooks.handle = async cmd => received.push(cmd);
  t.after(() => { hooks.handle = null; });
  const answers = await converse('push the branch');
  assert.deepEqual(received, []);
  assert.match(answers[0], /Which one: `push T81` .*`push T80`/);
});

test('push, merge and update requests are never planned as agent work', async () => {
  tasks._test.state().tasks = {};
  hooks.handle = null;
  for (const request of ['plan hub Push the branch. And update', 'plan hub merge T78', 'plan hub update', 'plan retro please push it']) {
    const out = [];
    await tasks.handle(request, 'owner', {}, s => out.push(s), { ownerProfile: true, channel: 'hq' });
    assert.match(out[0], /a Jarvis step, not agent work/, request);
  }
  assert.deepEqual(Object.keys(tasks._test.state().tasks), [], 'no task was created');
});

function mergeScenario(t, checks) {
  const sha = 'c'.repeat(40);
  tasks._test.state().tasks = { T78: { id: 'T78', repo: 'server-hub', status: 'done', request: 'Fix the hub update' } };
  let polls = 0;
  const response = (status, data) => ({ ok: status < 300, status, json: async () => data });
  t.mock.method(global, 'fetch', async (url, { method }) => {
    if (url.includes('/check-runs?')) { polls++; return response(200, checks(polls, sha)); }
    if (url.endsWith('/git/ref/heads/jarvis/T78')) return response(200, { ref: 'refs/heads/jarvis/T78', object: { type: 'commit', sha } });
    if (url.endsWith('/compare/main...' + sha)) return response(200, { ahead_by: 1, files: [{ filename: 'a.js' }] });
    if (url.includes('/pulls?state=open&base=main&head=')) return response(200, []);
    if (url.endsWith('/pulls') && method === 'POST') return response(201, { number: 144, base: { ref: 'main' }, head: { sha, ref: 'jarvis/T78', repo: { full_name: 'org/server-hub' } } });
    if (url.endsWith('/pulls/144/merge')) return response(200, { merged: true, sha: 'd'.repeat(40) });
    throw Error('Unexpected call: ' + url);
  });
  hooks.ciPollMs = 1;
  t.after(() => { delete hooks.ciPollMs; delete hooks.ciWaitMs; });
  const replies = [];
  const send = cmd => tasks.handle(cmd, 'owner', { GITHUB_OWNER: 'org', JARVIS_PUSH_TOKEN: 'test-only' }, async m => replies.push(m), { channel: 'hq' });
  return { replies, send, polls: () => polls };
}
const hubRun = (sha, status, conclusion) => ({ total_count: 1, check_runs: [{ name: 'Hub checks', app: { slug: 'github-actions' }, head_sha: sha, status, conclusion }] });

test('confirm merge waits for the Hub checks the new PR starts, then merges', async t => {
  const { replies, send, polls } = mergeScenario(t, (n, sha) => n === 1 ? { total_count: 0, check_runs: [] } : n === 2 ? hubRun(sha, 'in_progress', null) : hubRun(sha, 'completed', 'success'));
  await send('merge T78');
  await send('confirm merge T78');
  assert.match(replies.at(-2), /PR #144 · waiting for Hub checks .*I'll merge T78 when they pass/);
  assert.match(replies.at(-1), /^Merged \*\*T78\*\* into main \(PR #144/);
  assert.equal(polls(), 3);
});

test('checks that fail or never finish stop the merge', async t => {
  const failing = mergeScenario(t, (n, sha) => n === 1 ? { total_count: 0, check_runs: [] } : hubRun(sha, 'completed', 'failure'));
  await failing.send('merge T78');
  await failing.send('confirm merge T78');
  assert.match(failing.replies.at(-1), /PR #144 · GitHub Actions · 1 failed\. Retry merge T78/);
  assert.equal(tasks._test.state().tasks.T78.merged, undefined);
});

test('checks still running after the wait stop the merge', async t => {
  const slow = mergeScenario(t, (n, sha) => hubRun(sha, 'in_progress', null));
  hooks.ciWaitMs = 20;
  await slow.send('merge T78');
  await slow.send('confirm merge T78');
  assert.match(slow.replies.at(-1), /1 pending after 10 minutes\. Retry merge T78/);
  assert.equal(tasks._test.state().tasks.T78.merged, undefined);
});
