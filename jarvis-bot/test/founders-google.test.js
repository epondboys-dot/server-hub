'use strict';
require('./isolate-home');
// Owner, Dec 8: Bridges Google for founders in their channel. Bridges account only, Gmail limited to mail the owner
// labeled Jarvis-Founders, drafts only, and the channel has to opt in with "google" in the registry.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { command } = require('../gmail');
const rules = require('../channel-rules');

test('founders mail: labeled Bridges mail only, never the personal account', async () => {
  const calls = [];
  let approved=true;
  const open = async account => { calls.push(['open', account]); return async (route, body) => {
    calls.push([route, body]);
    if (route==='labels') return {labels:[{id:'Label_123',type:'user',name:'Jarvis-Founders'}]};
    if (route.startsWith('messages?')) return { messages: [{ id: 'm1' }] };
    if (route.startsWith('messages/')) return { labelIds:approved?['Label_123']:[],threadId: 't1', snippet: 'Board meeting moved', payload: { headers: [
      { name: 'From', value: 'Colin <colin@example.org>' }, { name: 'Subject', value: 'Board meeting' }, { name: 'Message-ID', value: '<a@b.org>' }] } };
    if (route === 'drafts') return { message: { id: 'd1' } };
  }; };
  const write = async () => 'Thanks, Thursday works. [time]';
  const opts = { open, write, label: 'Jarvis-Founders' };
  assert.equal(await command('mail summary', 'f1/ch', {}, opts), 'Only the Bridges account is available here.');
  assert.equal(calls.length, 0, 'personal account never opened');
  const out = await command('bridges mail summary', 'f1/ch', {}, opts);
  assert.deepEqual(calls[0], ['open', 'bridges']);
  assert.match(decodeURIComponent(calls[2][0]), /q=label:"Jarvis-Founders" newer_than:7d/);
  assert.match(out, /labeled Jarvis-Founders, last 7 days/);
  assert.match(await command('bridges mail reply 1', 'f1/ch', {}, opts), /draft saved for review/);
  assert.ok(calls.some(c => c[0] === 'drafts'), 'a draft, not a send');
  assert.ok(!calls.some(c => /send/.test(c[0])));
  approved=false;
  assert.match(await command('bridges mail reply 1','f1/ch',{},opts),/no longer approved/);
  assert.equal(calls.filter(c=>c[0]==='drafts').length,1);
  assert.doesNotMatch(await command('bridges mail summary','f1/ch',{},opts),/Board meeting/);
  assert.match(await command('bridges mail reply 1', 'f2/ch', {}, opts), /refresh the summary/, 'reply numbers belong to the founder who listed them');
  assert.equal(await command('bridges mail summary', 'f1/ch', {}, { ...opts, label: 'x" OR label:inbox' }), 'Only the Bridges account is available here.', 'label can\'t inject a query');
});

test('the channel registry accepts "google" as an opt-in command', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')), file = path.join(dir, 'c.json');
  const people = ['635179172918067200', '557739467037736984'];
  fs.writeFileSync(file, JSON.stringify({ channels: { '1578452626884796651': { profile: 'bridges-founders', people,
    projects: ['bridges-app'], knowledge: ['bridges-app'], commands: ['chat', 'look', 'plan', 'help', 'google'], approve: 'people', training: 'off' } } }));
  if (process.platform !== 'win32') fs.chmodSync(file, 0o600);
  const reg = rules.load(file, null, () => {});
  assert.ok(reg, 'registry with google loads');
  assert.ok(reg.get('1578452626884796651').commands.includes('google'));
});
