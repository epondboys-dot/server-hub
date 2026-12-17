'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('after restart a waiting plan can be approved with its configured build agent', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-restart-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  const dir = path.join(home, 'hub', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  const statePath = path.join(dir, 'tasks.json');
  fs.writeFileSync(statePath, JSON.stringify({ next: 2,
    tasks: { T1: { id: 'T1', repo: 'server-hub', status: 'planned', queued: true, agent: 'claude', modelAsk: 'opus' } },
    prefs: { 'server-hub': { do: { agent: 'codex' } } },
  }));
  const tasks = require('../tasks');
  const plan = tasks._test.state().tasks.T1;
  assert.ok(!plan.queued);
  const gate = Promise.withResolvers();
  const job = tasks._test.exclusive('busy', assert.fail, () => gate.promise);
  try {
    await tasks.handle('approve T1', 'owner', {}, async () => {});
    assert.equal(plan.queued, true);
    assert.equal(plan.agent, 'codex');
    assert.equal(plan.modelAsk, null);
  } finally {
    plan.status = 'superseded';
    const idle = new Promise(resolve => tasks.whenIdle(resolve));
    gate.resolve();
    await job;
    await idle;
  }
  assert.equal(JSON.parse(fs.readFileSync(statePath, 'utf8')).tasks.T1.status, 'superseded');
});
