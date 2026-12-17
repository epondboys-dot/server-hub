'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('checked specialist answers survive restart, teach the right project and accept corrections', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-ratings-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_PROJECTS = path.join(home, 'projects');
  process.env.KB_DIR = path.join(home, 'kb');
  process.env.OLLAMA_URL = 'http://localhost:11434';
  const profiles = [];
  for (const repo of ['server-hub', 'retro-game-platform']) {
    fs.mkdirSync(path.join(home, 'projects', repo, '.git'), { recursive: true });
    for (const name of ['queue', 'docs']) profiles.push({ repo, name, checks: ['Read the README.'] });
  }
  const dir = path.join(home, 'hub/tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks.json'), JSON.stringify({ tasks: {}, specialists: profiles }));
  const requests = [];
  let confident = true;
  t.mock.method(require('../local-agent'), 'ask', async (cfg, request) => {
    requests.push(request);
    return { text: 'Fixture answer\nSource: README.md:1', confident, rounds: 2 };
  });
  let tasks = require('../tasks');
  const replies = [];
  const run = async text => { await tasks.localQuestion(text, {}, msg => replies.push(msg)); return replies.at(-1); };
  const ask = 'local agent ask hub queue How does task approval work?';
  const answer = await run(ask);
  const id = answer.match(/local agent rate ([a-f0-9]{12}) /)[1];
  assert.match(await run('local agent rate 000000000000 correct Some note'), /Unknown answer ID/);
  assert.match(await run(`local agent rate ${id} wrong`), /what you verified/);
  await run(`local agent rate ${id} wrong The owner selects a task. password=fixture123`);
  delete require.cache[require.resolve('../tasks')];
  tasks = require('../tasks');
  await run(ask);
  assert.match(requests.at(-1).knowledge, /owner selects a task\. password=\[masked\]/);
  assert.match(await run('local results'), /Owner checked 1 of 2 specialist answers: 0 correct, 1 wrong/);
  for (const query of ['local agent ask retro queue What changed?', 'local agent ask hub docs Where is it?', 'local ask hub What changed?']) {
    await run(query);
    assert.ok(!requests.at(-1).knowledge);
  }
  const kb = require('../knowledge');
  const prompts = [];
  t.mock.method(global, 'fetch', async (url, opts) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const body = JSON.parse(opts.body);
    if (url.endsWith('/api/chat')) {
      prompts.push(body.messages.at(-1).content);
      return { ok: true, json: async () => ({ message: { content: 'Fixture card.' } }) };
    }
    return { ok: true, json: async () => ({ embeddings: body.input.map(() => [1, 0]) }) };
  });
  const learn = () => kb.learn({ cards: true, log() {} });
  const context = project => kb.contextFor('task approval', 30, 0, project);
  await learn();
  assert.match(await context('server-hub'), /owner selects a task/);
  assert.doesNotMatch(await context('retro-game-platform'), /owner selects a task/);
  assert.ok(prompts.find(s => s.includes('"server-hub"')).includes('password=[masked]'));
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'tasks.json'), 'utf8'), /fixture123|How does task approval|Fixture answer/);
  await run(`local agent rate ${id} correct Approval requires the task ID.`);
  assert.match(await run('local results'), /Owner checked 1 of 4 specialist answers: 1 correct, 0 wrong/);
  await learn();
  assert.doesNotMatch(await context('server-hub'), /owner selects a task/);
  assert.match(await context('server-hub'), /Approval requires the task ID/);
  await run(`local agent unrate ${id}`);
  confident = false;
  assert.doesNotMatch(await run(ask), /local agent rate/);
  assert.ok(!requests.at(-1).knowledge);
  assert.match(await run('local results'), /Owner checked 0 of 4/);
  await learn();
  assert.doesNotMatch(await context('server-hub'), /Approval requires the task ID/);
});
