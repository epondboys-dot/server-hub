'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('attention reads saved tasks after a restart, pages decisions, and suggests the matching task ID', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-attention-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  const dir = path.join(home, 'hub/tasks');
  fs.mkdirSync(dir, { recursive: true });
  const tasks = {};
  function add(n, status, extra = {}) {
    const id = 'T' + n;
    tasks[id] = { id, n, channel: 'a', repo: 'server-hub', request: 'test request', status, ...extra };
  }
  for (let n = 1; n <= 5; n++) add(n, 'planned');
  add(6, 'working', { plan: 'saved plan' });
  add(7, 'done', { repo: 'bridges-app', pushed: true });
  add(8, 'done', { pushed: true });
  add(9, 'done', { empty: true });
  add(10, 'done', { merged: true });
  add(11, 'planned', { channel: 'b' });
  add(12, 'superseded');
  const stateFile = path.join(dir, 'tasks.json');
  const saved = JSON.stringify({ next: 13, tasks });
  fs.writeFileSync(stateFile, saved);
  const api = require('../tasks');
  // Simulate a previously waiting plan now approved and queued in this process.
  api._test.state().tasks.T3.queued = true;
  const replies = [];
  t.mock.method(global, 'fetch', async () => ({ ok: false, status: 403, json: async () => ({ message: 'offline fixture' }) }));
  const run = async (text, channel = 'a') => {
    assert.ok(api.isTaskCommand(text));
    await api.handle(text, 'owner', { JARVIS_PUSH_TOKEN: 'test-only' }, async msg => replies.push(msg), { channel });
    return replies.at(-1);
  };
  const page1 = await run('What needs me?');
  const page2 = await run('attention 2');
  const all = page1 + page2;
  assert.match(page1, /7 recorded · page 1\/2/);
  assert.match(page1, /interrupted · `details T6`/);
  assert.match(page1, /plan ready · `approve T5`/);
  assert.match(all, /pushed · preview with `merge T8`/);
  assert.match(page2, /founder review · `details T7`/);
  assert.doesNotMatch(all, /T(?:3|9|10|11|12)\b|merge T7/);
  assert.match(await run('attention 3'), /Only 2 page/);
  assert.match(await run('attention', 'empty-channel'), /No tasks in this channel/);
  assert.equal(fs.readFileSync(stateFile, 'utf8'), saved);
});
