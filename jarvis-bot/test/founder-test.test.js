'use strict';
require('./isolate-home');
// Dec 9 live founder test: plain-words plans, finding on-screen text in the code, and email requests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parse } = require('../channel-rules');
const { createWork } = require('../channel-work');
const { naturalDraft } = require('../founder-mail');
const rule = require('../jarvis-channels.example.json').channels['1578452626884796651'];
const founder = rule.people[2];

test('plain-words plan and change requests start a plan; questions stay questions', () => {
  const r = { ...rule, commands: ['chat', 'look', 'plan', 'revise', 'go', 'push', 'help'] };
  assert.deepEqual(parse(r, 'I want to plan changes to the bridge app on the home screen the word superpower change the color to red'),
    { cmd: 'plan', arg: 'the bridge app on the home screen the word superpower change the color to red', id: undefined });
  assert.equal(parse(r, 'change the color of superpower on the home screen to red').cmd, 'plan');
  assert.equal(parse(r, 'Can you make the welcome text shorter?').cmd, 'plan');
  assert.equal(parse(r, 'how does the scoring work?').cmd, 'chat');
  assert.equal(parse(r, 'what does the home screen say?').cmd, 'chat');
  assert.equal(parse(r, 'write a poem about bananas'), null);
  assert.equal(parse(r, 'change the trading desk settings'), null);
  assert.equal(parse({ ...r, commands: ['chat'] }, 'change the title color to red'), null, 'plan must be allowed in the channel');
});

test('email requests in plain words become drafts, never sends', () => {
  assert.deepEqual(naturalDraft('Can you send an email to Colin.jenkins98@gmail.com saying “Test” in the subject and the body of the email'),
    { to: 'Colin.jenkins98@gmail.com', subject: 'Test', body: 'Test' });
  assert.deepEqual(naturalDraft('write an email to rico@example.org about the January board meeting.'),
    { to: 'rico@example.org', subject: 'the January board meeting', body: null });
  assert.deepEqual(naturalDraft('email a@b.co'), { to: 'a@b.co', subject: null, body: null });
  assert.equal(naturalDraft('mail draft to a@b.co about x'), null, 'explicit commands are handled elsewhere');
  assert.equal(naturalDraft('what does the email screen look like?'), null);
  assert.equal(naturalDraft('send the plan to the team'), null);
});

test('plans see the file that contains named on-screen text, and large files only as read-only excerpts', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'founder-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'bridges-app');
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  fs.mkdirSync(path.join(repo, 'src/components'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'src/pages'), { recursive: true });
  git('init', '-q');
  // Filler that out-ranks by name alone ("home", "screen", "color") and fills the budget.
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(repo, `src/components/HomeScreenColor${i}.jsx`), `export const x${i} = "${'a'.repeat(1500)}";\n`);
  fs.writeFileSync(path.join(repo, 'src/components/Hero.jsx'), 'export default () => <h1>Unlock your <span>superpower</span></h1>;\n');
  const big = Array.from({ length: 900 }, (_, i) => i === 450 ? '  <p className="tagline">Find your superpower</p>' : `  <div key="${i}">filler line ${i}</div>`).join('\n');
  fs.writeFileSync(path.join(repo, 'src/pages/Landing.jsx'), big + '\n');
  git('add', '.'); git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'base');

  const prompts = []; let n = 1, buildPath = 'src/pages/Landing.jsx';
  const work = createWork({ dir: path.join(root, 'tasks'), projects: root, allocate: () => 'T' + n++, context: async () => '',
    generate: async (cfg, messages, signal, build) => {
      prompts.push(JSON.parse(messages.at(-1).content));
      return build ? JSON.stringify({ files: [{ path: buildPath, content: 'x' }] }) : '1. Edit Hero.jsx.';
    } });
  const replies = [];
  const send = text => work(rule, { author: founder, channel: '1578452626884796651' }, text, {}, async m => replies.push(m));

  await send('I want to plan changes to the bridge app on the home screen the word superpower change the color to red');
  const seen = prompts[0];
  assert.ok(seen.files.some(f => f.name === 'src/components/Hero.jsx'), 'the small file containing the word is sent whole');
  assert.equal(seen.files.some(f => f.name === 'src/pages/Landing.jsx'), false, 'the large file is never sent whole');
  assert.equal(seen.excerpts[0].name, 'src/pages/Landing.jsx');
  assert.match(seen.excerpts[0].text, /451: .*Find your superpower/);
  assert.ok(seen.excerpts[0].text.length <= 6000);
  assert.match(replies.at(-1), /^T1 · 1\. Edit Hero\.jsx\.\n\nNext: `revise T1 <change>`, or `go T1`/);

  await send('go T1');
  assert.match(replies.at(-1), /T1 needs src\/pages\/Landing\.jsx, which is too large to edit from this channel/);
  assert.throws(() => git('rev-parse', '--verify', 'refs/heads/jarvis/T1'));
});
