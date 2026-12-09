'use strict';
// Owner, Dec 8: Bridges (and X3) learn in their own spaces, never mixed into Jarvis's main training file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('Bridges and X3 work goes to separate learning spaces, never the main one; off switches work', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-spaces-'));
  process.env.HOME = process.env.USERPROFILE = home; process.env.TRAINING_DIR = path.join(home, 'hub', 'training');
  for (const m of ['../training', '../x3-admin', '../x3-admin-run']) delete require.cache[require.resolve(m)];
  const tr = require('../training');
  fs.mkdirSync(path.join(home, 'hub', 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(home, 'hub', 'tasks', 'tasks.json'), JSON.stringify({ tasks: {
    T1: { id: 'T1', repo: 'server-hub', kind: 'look', status: 'answered', agent: 'claude', plan: 'hub answer' },
    T2: { id: 'T2', repo: 'bridges-app', profile: 'bridges-founders', training: 'off', status: 'done', agent: 'claude', plan: 'founder plan token=abcdefghijklmnop1234', merged: true },
    T3: { id: 'T3', repo: 'x3-discord-admin-ai', profile: 'x3-owner', training: 'off', kind: 'look', status: 'answered', agent: 'claude', plan: 'x3 answer' } } }));
  fs.mkdirSync(path.join(home, 'hub'), { recursive: true });
  fs.writeFileSync(path.join(home, 'hub', 'x3-admin.jsonl'), JSON.stringify({ id: 'A1', request: 'lock general', ops: [{ op: 'channel.lock', channel: 'general' }], done: ['Locked'] }) + '\n');
  tr.configure({});
  const s = tr.collect();
  const main = fs.readFileSync(path.join(tr.DIR, 'examples.jsonl'), 'utf8');
  assert.match(main, /hub answer/);
  assert.doesNotMatch(main, /founder plan|x3 answer|lock general/, 'main space stays clean');
  const bridges = fs.readFileSync(path.join(tr.SEGMENT_DIR('bridges'), 'examples.jsonl'), 'utf8');
  const x3 = fs.readFileSync(path.join(tr.SEGMENT_DIR('x3'), 'examples.jsonl'), 'utf8');
  assert.doesNotMatch(bridges, /founder plan/); assert.doesNotMatch(bridges, /x3 answer|hub answer|abcdefghijklmnop1234/);
  assert.doesNotMatch(x3, /x3 answer/); assert.match(x3, /lock general/); assert.doesNotMatch(x3, /founder plan|hub answer/);
  assert.deepEqual(s.segments, { bridges: 0, x3: 1 });
  tr.configure({ BRIDGES_LEARNING: 'off', X3_LEARNING: 'off' });
  assert.deepEqual(tr.collect().segments, { bridges: 'off', x3: 'off' });
  assert.equal(tr.mayLearn({ repo: 'bridges-app' }), false, 'still never in the main space');
  // Undo retires an admin example. Member and message actions never become automatic examples.
  tr.configure({});
  fs.appendFileSync(path.join(os.homedir(),'hub','x3-admin.jsonl'),JSON.stringify({undoOf:'A1'})+'\n');
  assert.equal(tr.collect().segments.x3,0);
  const {learnable}=require('../x3-admin-run');
  for(const op of ['role.add','msg.post','member.timeout']) assert.equal(learnable({ops:[{op}]}),false);
});
