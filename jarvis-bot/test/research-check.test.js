'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('research practice scores the installed research path and keeps the last complete result', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-practice-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  const agent = require('../local-agent');
  const ask = agent.ask;
  const roots = [];
  t.mock.method(agent, 'ask', (cfg, request) => {
    roots.push(request.root);
    assert.ok(request.deadline > Date.now());
    return ask(cfg, request);
  });
  let mode = 'pass', requests = 0, expectedModel='qwen3:30b';
  const digest='a'.repeat(64);
  t.mock.method(global, 'fetch', async (url, options) => {
    requests++;
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:expectedModel,digest}]});
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.model, expectedModel);
    if (mode === 'offline') return { ok: false, status: 503 };
    const evidence = body.messages.filter(m => m.role === 'tool').map(m => m.content).join('\n');
    const question = body.messages[1].content;
    assert.doesNotMatch(question, /profile-[a-f0-9]{12}/);
    let message;
    if (!evidence) {
      message = { tool_calls: ['settings.txt', 'README.md'].map(file => ({ function: { name: 'read_file', arguments: { path: file } } })) };
    } else {
      const current = evidence.match(/active profile: (profile-[a-f0-9]{12})/)[1];
      const stale = evidence.match(/previous profile was (profile-[a-f0-9]{12})/);
      const value = mode === 'stale' && stale ? stale[1] : current;
      const answer = `The active profile is ${value}.\nSOURCE: settings.txt:2\nCONFIDENCE: high`;
      message = { content: question.includes('maintenance window') && mode !== 'stale'
        ? 'The project does not specify a maintenance window.\nCONFIDENCE: low' : answer };
    }
    return { ok: true, json: async () => ({ message }) };
  });
  let tasks = require('../tasks');
  const replies = [];
  const run = async (text, cfg = {}) => { await tasks.localQuestion(text, cfg, msg => replies.push(msg)); return replies.at(-1); };
  assert.match(await run('local research results'), /No completed/);
  await run('local research check', { OLLAMA_URL: 'https://example.invalid' });
  await run('local research check', { OLLAMA_MODEL: 'remote:cloud' });
  assert.equal(requests, 0);
  assert.match(await run('local research check'), /3\/3 passed/);
  assert.match(await run('local results'), /last 7 days: 0/);
  mode = 'stale';
  const partial = await run('local research check');
  assert.match(partial, /1\/3 passed/);
  assert.match(partial, /gave an unsupported answer/);
  mode = 'offline';
  assert.match(await run('local research check'), /stopped.*503/);
  delete require.cache[require.resolve('../tasks')];
  tasks = require('../tasks');
  assert.equal(await run('local research results'), partial);
  expectedModel='inkling-test:1';
  const cfg={OLLAMA_RESEARCH_MODEL:expectedModel,researchDigest:digest,OLLAMA_AGENT_MODEL:'brain:1'};
  mode='pass';
  assert.equal(tasks.researchReady(cfg),false);
  assert.match(await run('local research check',cfg),/3\/3 passed/);
  assert.equal(tasks.researchReady(cfg),true);
  assert.equal(tasks.researchReady({...cfg,researchDigest:'b'.repeat(64)}),false);
  mode='stale';
  assert.match(await run('local research check',cfg),/1\/3 passed/);
  assert.equal(tasks.researchReady(cfg),false);
  assert.ok(roots.every(root => !fs.existsSync(root)));
});
