'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('changing an owner review refreshes only its project skill card', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-card-feedback-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_PROJECTS = path.join(home, 'projects');
  process.env.KB_DIR = path.join(home, 'knowledge');
  process.env.OLLAMA_URL = 'http://localhost:11434';
  const kb = require('../knowledge');
  for (const project of ['server-hub', 'retro-game-platform']) {
    const root = path.join(process.env.KB_PROJECTS, project);
    fs.mkdirSync(path.join(root, '.git'), { recursive: true });
    fs.writeFileSync(path.join(root, 'README.md'), project + ' documentation.');
  }
  const prompts = [], playbooks = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const body = JSON.parse(options.body);
    if (url.endsWith('/api/chat')) {
      const content = body.messages.at(-1).content;
      (/agents playbook|write your playbook/i.test(content) ? playbooks : prompts).push(content);
      return { ok: true, json: async () => ({ message: { content: 'Skill card' } }) };
    }
    return { ok: true, json: async () => ({ embeddings: body.input.map(() => [1, 0]) }) };
  });
  const learn = () => kb.learn({ cards: true, log() {} });
  await learn();
  assert.equal(prompts.length, 2);
  const reviews = path.join(home, 'hub/reviewer');
  fs.mkdirSync(reviews, { recursive: true });
  const record = { review: { id: 'T9', head: 'abc', model: 'local', runId: '123', result: { verdict: 'issue', reason: 'unverified hypothesis' } },
    rating: 'false-alarm', note: 'Approval is checked before queueing. password=fixture123' };
  const put = entries => fs.writeFileSync(path.join(reviews, 'feedback.json'), JSON.stringify(entries));
  put([record]);
  await learn();
  assert.equal(prompts.length, 3);
  assert.match(prompts.at(-1), /project "server-hub"/);
  assert.match(prompts.at(-1), /false-alarm: Approval is checked before queueing\. password=\[masked\]/);
  assert.doesNotMatch(prompts.at(-1), /unverified hypothesis|fixture123/);
  assert.match(playbooks.at(-1), /false-alarm: Approval is checked/); // the brain's playbook learns from the review too
  await learn();
  assert.equal(prompts.length, 3);
  put([{ ...record, rating: 'missed', note: 'Queued tasks also check approval at dispatch.' }]);
  await learn();
  assert.equal(prompts.length, 4);
  assert.match(prompts.at(-1), /missed: Queued tasks also check approval at dispatch/);
  assert.doesNotMatch(prompts.at(-1), /false-alarm/);
  put([]);
  await learn();
  assert.equal(prompts.length, 5);
  assert.doesNotMatch(prompts.at(-1), /Owner-checked reviews|Queued tasks/);
});
