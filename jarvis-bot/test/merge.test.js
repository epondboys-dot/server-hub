'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-merge-'));
process.env.HOME = process.env.USERPROFILE = home;
const tasks = require('../tasks');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const first = 'a'.repeat(40), second = 'b'.repeat(40);

function scenario(t, { fallback = false, moveDuringMerge = false, repo = 'server-hub' } = {}) {
  const task = { id: 'T51', repo, status: 'done', request: 'sample' };
  tasks._test.state().tasks = { T51: task };
  const calls = [], replies = [];
  let sha = first;
  const response = (status, data) => ({ ok: status < 300, status, json: async () => data });
  t.mock.method(global, 'fetch', async (url, { method, body }) => {
    const payload = body && JSON.parse(body);
    if(url.includes('/check-runs?')) return response(200,{total_count:1,check_runs:[{name:'Hub checks',app:{slug:'github-actions'},head_sha:sha,status:'completed',conclusion:'success'}]});
    calls.push({ url, method, payload });
    if (url.endsWith('/git/ref/heads/jarvis/T51')) return response(200, { ref: 'refs/heads/jarvis/T51', object: { type: 'commit', sha } });
    if (url.endsWith('/compare/main...' + first)) return response(200, { ahead_by: 1, files: [{ filename: 'test.js' }] });
    if (url.includes('/pulls?state=open&base=main&head=')) return fallback ? response(403, { message: 'permission' }) : response(200, [
      { number: 9, base: { ref: 'main' }, head: { sha, ref: 'jarvis/T51', repo: { full_name: 'org/server-hub' } } },
    ]);
    if (url.endsWith('/pulls/9/merge')) return moveDuringMerge ? response(409, { message: 'head changed' }) : response(200, { merged: true, sha: second });
    if (url.endsWith('/merges')) return response(201, { sha: second });
    throw Error('Unexpected call: ' + url);
  });
  const send = async (command,user='owner',channel='hq') => {
    await tasks.handle(command, user, { GITHUB_OWNER: 'org', JARVIS_PUSH_TOKEN: 'test-only' }, async msg => replies.push(msg),{channel});
    return replies.at(-1);
  };
  return { calls, task, send, move: () => { sha = second; } };
}

for (const fallback of [false, true]) {
  test(fallback?'missing PR permission blocks task merges':'task merge pins the preview commit', async t => {
    const { calls, task, send } = scenario(t, { fallback });
    assert.match(await send('merge T51'), /aaaaaaaa/);
    if(fallback) {
      assert.match(await send('confirm merge T51'),/refused/);
      assert.ok(calls.every(c=>c.method==='GET'));
      assert.ok(!task.merged);
      return;
    }
    assert.match(await send('confirm merge T51'), /Merged/);
    const request = calls.at(-1);
    assert.equal(request.payload.sha, first);
    assert.equal(task.mergedHead, first);
  });
}

test('merge preview discloses stale evidence and must be repeated if warnings change',async t=>{
  const {task,send,calls}=scenario(t);
  task.checkedHead=second;
  assert.match(await send('merge T51'),/changed since testing/);
  task.checkedHead=first;
  assert.match(await send('confirm merge T51'),/review it again/);
  assert.match(await send('merge T51'),/lacks a complete/);
  assert.ok(calls.every(c=>c.method==='GET'));
});

test('only the previewing account and channel can confirm a task merge',async t=>{
  const {send,calls}=scenario(t);
  await send('merge T51');
  assert.match(await send('confirm merge T51','other'),/first so you can see/);
  assert.match(await send('confirm merge T51','owner','other'),/first so you can see/);
  assert.ok(calls.every(c=>c.method==='GET'));
  assert.match(await send('confirm merge T51'),/Merged/);
});

test('a changed branch consumes the preview without sending any merge request', async t => {
  const { calls, move, task, send } = scenario(t);
  await send('merge T51');
  move();
  assert.match(await send('confirm merge T51'), /review it again/);
  assert.match(await send('confirm merge T51'), /first so you can see/);
  assert.ok(calls.every(call => call.method === 'GET'));
  assert.ok(!task.merged);
});

test('GitHub rejecting the expected head does not fall through to a direct merge', async t => {
  const { calls, task, send } = scenario(t, { moveDuringMerge: true });
  await send('merge T51');
  assert.match(await send('confirm merge T51'), /review it again/);
  assert.equal(calls.at(-1).method, 'PUT');
  assert.ok(!task.merged);
});

test('Bridges refuses preview and confirmation before any GitHub operation', async t => {
  const { calls, send } = scenario(t, { repo: 'bridges-app' });
  assert.match(await send('merge T51'), /founder/);
  assert.match(await send('confirm merge T51'), /founder/);
  assert.equal(calls.length, 0);
});
