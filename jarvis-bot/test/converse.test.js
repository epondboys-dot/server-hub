// Phone phrases Jarvis must handle without guessing: "go" with several plans waiting, "push it" after switching
// projects, and "no, I meant <project>". Runs against a throwaway home folder, a fake local router (Ollama) answer
// and a stand-in for handle(), and records what Jarvis replies. Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-'));
process.env.HOME = home; // before tasks.js reads os.homedir()
const tasks = require('../tasks');
const { hooks, state } = tasks._test;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

let route = null; // what the fake router answers next
global.fetch = async () => ({ ok: true, json: async () => ({ message: { content: JSON.stringify(route || { intent: 'chat' }) } }) });

let n = 100, chan = 0;
function setup() {
  const s = state();
  s.tasks = {}; s.next = 100; s.focus = {};
  const calls = [], replies = [];
  hooks.handle = async (cmd) => { calls.push(cmd); };
  const channel = `c${++chan}`;
  const reply = async (m) => { replies.push(String(m)); };
  const say = (text) => tasks.converse(text, 'owner', {}, reply, { channel, history: [] });
  const add = (repo, status, extra = {}) => {
    const id = `T${++n}`;
    s.tasks[id] = { id, n, repo, status, channel, request: `work ${id}`, plan: `plan ${id}`, created: new Date().toISOString(), ...extra };
    return s.tasks[id];
  };
  return { s, calls, replies, channel, say, add };
}

// ---- "go" ----
test('"go" with two plans waiting asks which one and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  const a = add('the-crease', 'planned'), b = add('retro-game-platform', 'planned');
  route = { intent: 'chat' };
  await say('go');
  assert.deepStrictEqual(calls, [], 'nothing should be approved');
  const r = replies.join('\n');
  assert.match(r, /Which one/);
  assert.ok(r.includes(`${a.id} (crease)`) && r.includes(`${b.id} (retro)`), r);
  assert.match(r, /approve T<n>/);
});

test('"go, and then ..." with two plans waiting asks which one and approves nothing', async () => {
  const { calls, replies, say, add } = setup();
  add('the-crease', 'planned'); add('retro-game-platform', 'planned');
  route = { intent: 'chat' };
  await say('go and then look at the desk');
  assert.ok(!calls.some(c => /^approve /.test(c)), `approved: ${calls}`);
  assert.match(replies.join('\n'), /Which one/);
});

test('clear case: "go" with one plan waiting approves it', async () => {
  const { calls, say, add } = setup();
  const a = add('the-crease', 'planned');
  await say('go');
  assert.deepStrictEqual(calls, [`approve ${a.id}`]);
});

// ---- "push it" ----
test('"push it" after switching projects asks which task instead of pushing', async () => {
  const { s, calls, replies, channel, say, add } = setup();
  const retro = add('retro-game-platform', 'done');
  add('server-hub', 'done', { pushed: new Date().toISOString() }); // newest, but already pushed
  s.focus[channel] = 'ai-daytrading-bot'; // the owner moved on to trading
  await say('push it');
  assert.deepStrictEqual(calls, [], `pushed: ${calls}`);
  const r = replies.join('\n');
  assert.match(r, /Which/);
  assert.ok(r.includes(retro.id), r);
});

test('"push it" with two unpushed finished tasks asks which one', async () => {
  const { s, calls, replies, channel, say, add } = setup();
  const a = add('retro-game-platform', 'done'), b = add('server-hub', 'done');
  s.focus[channel] = 'server-hub';
  await say('push it');
  assert.deepStrictEqual(calls, []);
  const r = replies.join('\n');
  assert.ok(r.includes(a.id) && r.includes(b.id), r);
});

test('"push it" never picks an already pushed task', async () => {
  const { s, calls, say, add } = setup();
  const a = add('server-hub', 'done');
  add('server-hub', 'done', { pushed: new Date().toISOString() });
  await say('push it');
  assert.deepStrictEqual(calls, [`push ${a.id}`]);
});

test('clear case: "push it" with one finished task in the current project pushes it', async () => {
  const { s, calls, channel, say, add } = setup();
  const a = add('server-hub', 'done');
  s.focus[channel] = 'server-hub';
  await say('push it');
  assert.deepStrictEqual(calls, [`push ${a.id}`]);
});

// ---- "no, I meant Crease" ----
test('"no, I meant Crease" keeps the original request and agent choice and drops the wrong plan', async () => {
  const { s, calls, say, add } = setup();
  hooks.handle = async (cmd) => { calls.push(cmd); if (/^plan retro /.test(cmd)) add('retro-game-platform', 'planned', { request: cmd.slice(11) }); };
  route = { intent: 'work', project: 'retro', request: 'fix the slow highlight export', corrects_previous: false };
  await say('fix the slow highlight export using Codex');
  const wrong = Object.values(s.tasks).find(t => t.repo === 'retro-game-platform');
  assert.ok(wrong, 'the first message planned on retro');
  route = { intent: 'work', project: 'crease', request: 'no, I meant Crease', corrects_previous: true };
  await say('no, I meant Crease');
  const last = calls[calls.length - 1];
  assert.match(last, /^plan crease /);
  assert.match(last, /fix the slow highlight export/);
  assert.match(last, /using Codex/i);
  assert.doesNotMatch(last, /I meant/);
  assert.strictEqual(wrong.status, 'superseded', 'the retro plan should no longer wait for a go');
});

test('clear case: a new request after an earlier one plans its own request', async () => {
  const { calls, say } = setup();
  route = { intent: 'work', project: 'retro', request: 'add a pause menu' };
  await say('add a pause menu to retro');
  route = { intent: 'work', project: 'crease', request: 'speed up the highlight export', corrects_previous: false };
  await say('speed up the crease highlight export with medium effort');
  const last = calls[calls.length - 1];
  assert.match(last, /^plan crease speed up the highlight export/);
  assert.match(last, /medium effort/);
});
