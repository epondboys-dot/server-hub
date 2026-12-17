'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('local questions read the checkout and stop locally for uncertainty, failures and unsupported projects', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-local-ask-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  const root = path.join(home, 'projects/server-hub');
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.writeFileSync(path.join(root, 'README.md'), 'The fixture exports PNG previews.');
  const tasks = require('../tasks');
  const replies = [];
  const run = (text, cfg = {}) => tasks.localQuestion(text, cfg, async msg => replies.push(msg));
  let mode = 'answer', calls = 0;
  t.mock.method(global, 'fetch', async (url, opts) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(opts.redirect, 'error');
    const body = JSON.parse(opts.body);
    assert.equal(body.model, 'qwen3:30b');
    calls++;
    if (mode === 'error') return { ok: false, status: 503 };
    const content = 'README.md says this fixture exports PNG previews.\nSOURCE: README.md:1\nCONFIDENCE: high';
    const message = mode === 'answer' && !body.messages.some(m => m.role === 'tool')
      ? { tool_calls: [
        { function: { name: 'search', arguments: { pattern: 'PNG' } } },
        { function: { name: 'read_file', arguments: { path: 'README.md' } } },
      ] } : { content };
    return { ok: true, json: async () => ({ message }) };
  });
  await run('local ask hub What format are previews?');
  assert.match(replies.at(-1), /exports PNG/);
  mode = 'uncertain';
  await run('local ask hub What did the meeting decide?');
  assert.match(replies.at(-1), /could not verify/);
  mode = 'error';
  await run('local ask hub What tests exist?');
  assert.match(replies.at(-1), /Local lookup stopped.*503/);
  const requests = calls;
  for (const project of ['crease', 'sixes', 'unknown', 'constructor']) await run(`local ask ${project} What changed?`);
  await run('local ask hub test', { OLLAMA_AGENT_MODEL: 'qwen:cloud' });
  await run('local ask hub test', { OLLAMA_URL: 'https://example.invalid' });
  await run('local results');
  assert.match(replies.at(-1), /3\. Answered: 1\. Insufficient evidence: 1\. Errors: 1/);
  assert.equal(calls, requests);
  const ledger = fs.readFileSync(path.join(home, 'hub/usage.jsonl'), 'utf8');
  assert.doesNotMatch(ledger, /What tests exist|exports PNG/);
});
