const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const S = require('../x3-staff.js');
const rules = require('../channel-rules.js');

test('only answers when addressed', async () => {
  assert.equal(S.addressed('see you at 2', false), null);
  assert.equal(S.addressed('Jarvis, who is booked for PT tomorrow?', false), 'who is booked for PT tomorrow?');
  assert.equal(S.addressed('hey jarvis what is open', false), 'what is open');
  assert.equal(S.addressed('what is open', true), 'what is open');
  assert.equal(await S.answer('lunch?', false, null, {}), null);
});

test('refuses medical and personal questions before the model', async () => {
  let called = false;
  const deps = { ask: async () => { called = true; return 'x'; }, schedule: async () => 'data' };
  assert.equal(await S.answer('Jarvis, what injury does Mike have?', false, null, {}, deps), S.REFUSE);
  assert.equal(await S.answer('Jarvis, what is her phone number', false, null, {}, deps), S.REFUSE);
  assert.equal(called, false);
});

test('schedule questions get the schedule data; general ones do not', async () => {
  const seen = [];
  const deps = { ask: async (q, data) => { seen.push(data); return 'ok'; }, schedule: async () => 'SCHEDULE DATA' };
  await S.answer('Jarvis, which PT slots are open tomorrow?', false, null, {}, deps);
  await S.answer('Jarvis, how do I pin a message?', false, null, {}, deps);
  assert.deepEqual(seen, ['SCHEDULE DATA', '']);
  assert.equal(await S.answer('Jarvis', false, null, {}, deps), S.HELP);
});

test('x3-staff rule loads, lets channel members ask, and setChannel edits the registry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staff-'));
  const file = path.join(dir, 'ch.json');
  fs.writeFileSync(file, JSON.stringify({ channels: { '100000000000000001': { profile: 'owner' } } }), { mode: 0o600 });
  if (process.platform !== 'win32') fs.chmodSync(file, 0o600);
  const reg = rules.load(file, null, () => {});
  assert.ok(reg);
  assert.match(S.setChannel(reg, file, '100000000000000002', true, '100000000000000001'), /on in/);
  const again = rules.load(file, null, () => {});
  assert.equal(again.get('100000000000000002').profile, 'x3-staff');
  assert.ok(rules.gate(again, ['9'], null, { channel: '100000000000000002', author: '555555555555555555' }));
  assert.equal(rules.gate(again, ['9'], null, { channel: '100000000000000002', author: '5', bot: true }), null);
  assert.match(S.setChannel(again, file, '100000000000000001', true, '100000000000000001'), /your own channel/);
  assert.match(S.setChannel(again, file, '100000000000000002', false, '100000000000000001'), /off/);
  assert.equal(rules.load(file, null, () => {}).get('100000000000000002'), undefined);
});

test('model reasoning is never shown', () => {
  assert.equal(S.clean('Okay, let me think...\nlots of reasoning\n</think>\n\nAll PT slots booked Wednesday.'), 'All PT slots booked Wednesday.');
  assert.equal(S.clean('<think>hmm</think>Open: 1:30, 2:00.'), 'Open: 1:30, 2:00.');
  assert.equal(S.clean('Open: 1:30.'), 'Open: 1:30.');
});

test('staff channel must deny public viewing and local models must prove local weights',async()=>{
  const guild={roles:{everyone:{}}};
  assert.equal(S.privateChannel({guild}),false);
  for (const visible of [true,false]) assert.equal(S.privateChannel({guild,permissionsFor:()=>({has:()=>visible})}),!visible);
  const {chat}=require('../x3-local');
  const sent=[];
  const mock=async(url,opt)=>{sent.push(opt.body);return Response.json({remote_host:'remote',details:{family:'a'}});};
  const data={model:'a',messages:['private']};
  await assert.rejects(chat({OLLAMA_URL:'http://example.org'},data,500,mock));
  await assert.rejects(chat({},data,500,mock));
  assert.deepEqual(sent,['{"model":"a"}']);
});

test('unavailable schedule is reported directly without asking the model to guess',async()=>{
  const out=await S.answer('Jarvis, which PT slots are open?',false,null,{},{
    schedule:async()=>{throw Error('offline');},ask:()=>assert.fail('no inference')});
  assert.match(out,/unavailable/);
});
