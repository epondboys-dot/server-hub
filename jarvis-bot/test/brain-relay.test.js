require('./isolate-home');
// Dec 16 (owner): the brain chat works like a message in HQ #general. Approvals and installs stay in Discord.
// Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-relay-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
const relay = require('../brain-relay');
const tasks = require('../tasks');
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

function fakeHq() {
  const posted = [];
  const hq = { id: 'hq1', guildId: 'g1', guild: { id: 'g1' }, typing: 0,
    async send(m) { posted.push(typeof m === 'string' ? m : m.content); return { id: 'm' + posted.length }; },
    async sendTyping() { this.typing++; } };
  return { hq, posted };
}

test('approvals, installs, brain pairing and desk changes are held for Discord', () => {
  for (const t of ['confirm merge pr 155', 'approve T80', 'yes', 'Go ahead', 'go ahead with the retro plan', 'push T12',
    'update', 'Update everything.', 'confirm autopilot', 'repair codex', 'restart', 'reload', 'close brain', 'pair brain abcdef0123',
    'pause desk', 'stop the desk', 'kill switch', 'retry T9', 'accept completion T3', 'discard T4', 'commit sixes']) {
    assert.match(relay.held(t) || '', /OK in Discord/, t);
  }
  for (const t of ['What failed today?', 'update me on retro', 'updates', 'update status', 'merge 76', 'plan retro fix the save bug',
    'check my projects', 'how is crease doing?', 'go look at the retro logs', 'voice status', 'start autopilot for crease: tests']) {
    assert.equal(relay.held(t), null, t);
  }
});

test('a brain message is posted in HQ, runs through the handler as the owner and returns the replies', async () => {
  const { hq, posted } = fakeHq();
  let seen;
  const r = relay.create({ owners: ['111'], channel: async () => hq, user: async id => ({ id, bot: false, username: 'evan' }),
    handle: async msg => {
      seen = msg;
      await msg.channel.sendTyping();
      await msg.channel.send({ content: 'Retro: T76 failed on WebKit.' });
      await msg.channel.send({ content: '-# Planned T81.' });
    } });
  const out = await r.run('What failed on retro?', '111', { spoken: true });
  assert.equal(out, 'Retro: T76 failed on WebKit.\n\nPlanned T81.');
  assert.equal(posted[0], '🧠 **From the brain (spoken):** What failed on retro?');
  assert.deepEqual(posted.slice(1), ['Retro: T76 failed on WebKit.', '-# Planned T81.']);
  assert.equal(seen.brain, true);
  assert.equal(seen.author.id, '111');
  assert.equal(seen.channelId, 'hq1');
  assert.equal(seen.attachments.size, 0);
  assert.equal(seen.mentions.has(), false);
  assert.equal(hq.typing, 1);
  await assert.rejects(r.run('hi', '999'), /Not an owner/);
  assert.match(await r.run('confirm merge pr 3', '111'), /Send `confirm merge pr 3` in HQ/);
  assert.equal(posted.length, 3, 'held requests are not posted or run');
});

test('slow work answers with what arrived so far; later replies still reach HQ only', async () => {
  const { hq, posted } = fakeHq();
  let finish;
  const r = relay.create({ owners: ['111'], wait: 30, channel: async () => hq, user: async id => ({ id }),
    handle: async msg => { await msg.channel.send({ content: 'Started T82 on hub.' }); await new Promise(res => { finish = res; }); await msg.channel.send({ content: 'T82 done.' }); } });
  const out = await r.run('fix the flaky test on hub', '111');
  assert.match(out, /^Started T82 on hub\.\n\nStill working on it\. The rest will post in HQ\.$/);
  finish();
  await new Promise(res => setImmediate(res));
  assert.equal(posted.at(-1), 'T82 done.');
  assert.match(await r.run('status', '111'), /Done|Still/);
});

test('a failed request without replies says so', async () => {
  const { hq } = fakeHq();
  const r = relay.create({ owners: ['1'], channel: async () => hq, user: async id => ({ id }), handle: async () => { throw Error('boom'); } });
  assert.match(await r.run('status', '1'), /didn’t work/);
});

test('approvals reached through plain words are held when the request came from the brain', async () => {
  const { hooks } = tasks._test;
  const calls = [], replies = [];
  hooks.handle = async cmd => { calls.push(cmd); };
  try {
    const reply = async m => { replies.push(String(m)); };
    await tasks.handle('approve T80', 'owner', {}, reply, { remote: true });
    await tasks.handle('push T80', 'owner', {}, reply, { remote: true });
    await tasks.handle('confirm merge T80', 'owner', {}, reply, { remote: true });
    await tasks.handle('plan retro fix saves', 'owner', {}, reply, { remote: true });
    await tasks.handle('approve T80', 'owner', {}, reply, {});
    assert.deepEqual(calls, ['plan retro fix saves', 'approve T80']);
    assert.equal(replies.length, 3);
    assert.match(replies[0], /Send `approve T80` in HQ #general/);
  } finally { hooks.handle = null; }
});

test('the brain passes the owner account that opened it to the chat', async () => {
  const access = require('../brain-access');
  let started, asked;
  const brain = access.create({ channel: 'hq1', owners: ['111', '222'], domain: 'jarvis.example.ts.net', read: async () => ({}),
    ask: async (q, data, opts) => { asked = { q, viewer: opts.viewer, spoken: opts.spoken }; return 'ok'; },
    start: async options => { started = options; return { close() {}, onClose() {} }; } });
  assert.match(await brain.command('open my brain', '222', 'hq1'), /Jarvis brain/);
  assert.equal(await started.remote.ask('status?', {}, { spoken: true }), 'ok');
  assert.deepEqual(asked, { q: 'status?', viewer: '222', spoken: true });
});

test('Dec 16 test pass: changing an agent from the brain is held for Discord; looking is not', () => {
  const {HELD}=require('../brain-relay');
  for(const t of ['approve agent trading-plans','decline agent hub-plans','pause agent retro-plans','resume agent retro-plans','retire agent x'])assert.ok(HELD.test(t),t);
  for(const t of ['workplace','audit agent retro-plans','what agents are paused'])assert.ok(!HELD.test(t),t);
});
