'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resultPoller, learningCommand, withTyping, queueUpdate } = require('../discord-work');

test('the watched directory receives complete and distinct update requests', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-queue-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (src, dst) => {
    assert.equal(path.dirname(src), dir);
    assert.equal(path.dirname(dst), path.join(dir, 'queue'));
    assert.equal(fs.readFileSync(src, 'utf8'), 'hub tools');
    assert.equal(fs.existsSync(dst), false);
    rename(src, dst);
  });
  queueUpdate(dir, ['hub', 'tools']);
  queueUpdate(dir, ['hub', 'tools']);
  assert.equal(fs.readdirSync(path.join(dir, 'queue')).length, 2);
  assert.deepEqual(fs.readdirSync(dir), ['queue']);
});

test('failed and overlapping Discord sends only acknowledge a delivered update', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-update-reply-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = path.join(dir, 'update-result.txt'), seen = path.join(dir, 'bot', 'announced');
  fs.writeFileSync(result, 'id 100\nok 0\nFAILED: package install\n');
  const gate = Promise.withResolvers(), entered = Promise.withResolvers();
  let attempts = 0;
  const poll = resultPoller(result, seen, async (ok, body) => {
    attempts++;
    assert.equal(ok, false);
    assert.equal(body, 'FAILED: package install');
    if (attempts === 1) throw new Error('channel offline');
    entered.resolve();
    await gate.promise;
  });
  await assert.rejects(poll, /channel offline/);
  assert.equal(fs.existsSync(seen), false);
  const posting = poll();
  await entered.promise;
  assert.equal(await poll(), undefined);
  assert.equal(fs.existsSync(seen), false);
  gate.resolve();
  assert.equal(await posting, 'FAILED: package install');
  assert.equal(fs.readFileSync(seen, 'utf8'), '100');
  await poll();
  assert.equal(attempts, 2);
  const restarted = resultPoller(result, seen, () => { throw new Error('duplicate'); });
  assert.equal(await restarted(), undefined);
});

test('updates wait for queued and running Discord learning, even when typing fails', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-discord-learn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = dir;
  process.env.KB_DIR = path.join(dir, 'kb');
  const tasks = require('../tasks');
  const releaseTask = Promise.withResolvers(), releaseLearn = Promise.withResolvers(), idle = Promise.withResolvers();
  const channel = { sendTyping: async () => { throw new Error('Discord typing unavailable'); } };
  const messages = [], reply = async text => messages.push(text);
  let runs = 0, updated = false;
  const learn = learningCommand(tasks.exclusive, async () => {
    runs++;
    await releaseLearn.promise;
    return { projects: 1, passages: 3, embedded: 2 };
  });
  const active = tasks.exclusive('a project question', reply, () => releaseTask.promise);
  await learn(channel, reply);
  assert.equal(learn.isQueued(), true);
  await learn(channel, reply);
  assert.match(messages.join('\n'), /already running or queued/);
  tasks.whenIdle(() => { updated = true; idle.resolve(); });
  releaseTask.resolve();
  await active;
  assert.match(tasks.busyLabel(), /knowledge refresh/);
  assert.equal(learn.isQueued(), false);
  assert.equal(updated, false);
  releaseLearn.resolve();
  await idle.promise;
  assert.equal(runs, 1);
  assert.match(messages.at(-1), /Done: 1 projects, 3 passages/);
  assert.equal(await withTyping(channel, () => 'answered'), 'answered');
  const failing = learningCommand(tasks.exclusive, async () => { throw new Error('model offline'); });
  await assert.rejects(failing(channel, reply), /model offline/);
  await assert.rejects(failing(channel, reply), /model offline/);
  assert.equal(tasks.busyLabel(), null);
});

test('typing renews during slow jobs and stops after success or failure', async t => {
  t.mock.timers.enable({apis:['setInterval']});
  for (const fail of [false,true]) {
    let count = 0;
    const job = withTyping({sendTyping: () => count++}, async () => {
      await Promise.resolve();
      assert.equal(count,1);
      t.mock.timers.tick(8000);
      await Promise.resolve();
      assert.equal(count,2);
      if (fail) throw Error('generation failed');
      return 'PNG';
    });
    if (fail) await assert.rejects(job,/generation failed/);
    else assert.equal(await job,'PNG');
    t.mock.timers.tick(16000);
    await Promise.resolve();
    assert.equal(count,2);
  }
});
