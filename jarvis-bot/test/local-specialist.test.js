'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('the owner can draft a project specialist from learn and run it after a restart', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-specialist-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_DIR = path.join(home, 'kb');
  const root = path.join(home, 'projects/server-hub');
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.mkdirSync(path.join(home, 'projects/retro-game-platform/.git'), { recursive: true });
  fs.writeFileSync(path.join(root, 'README.md'), 'Two waiting plans require an explicit task ID.');
  let tasks = require('../tasks');
  const replies = [];
  const run = (text, cfg = {}) => tasks.localQuestion(text, cfg, async msg => replies.push(msg));
  const draft = 'local agent draft hub queue Explain approval and queue behavior';
  const check = 'Read the task approval tests before explaining what go does.';
  let calls = 0, malformed = true;
  t.mock.method(global, 'fetch', async (url, opts) => {
    calls++;
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(opts.redirect, 'error');
    const body = JSON.parse(opts.body);
    assert.equal(body.model, 'qwen3:30b');
    let message;
    if (body.format) {
      assert.equal(body.tools, undefined);
      assert.match(body.messages[1].content, /learned project marker/);
      message = { content: JSON.stringify({ checks: malformed ? [3] : [check] }) };
    } else {
      assert.match(body.messages[1].content, /Read the task approval tests/);
      assert.deepEqual(body.tools.map(tool => tool.function.name), ['list_files', 'read_file', 'search']);
      message = body.messages.some(m => m.role === 'tool')
        ? { content: 'README.md says that two waiting plans require an explicit task ID.\nSOURCE: README.md:1\nCONFIDENCE: high' }
        : { tool_calls: [
          { function: { name: 'search', arguments: { pattern: 'plans' } } },
          { function: { name: 'read_file', arguments: { path: 'README.md' } } },
        ] };
    }
    return { ok: true, json: async () => ({ message }) };
  });
  await run(draft);
  assert.match(replies.at(-1), /Run `learn`/);
  const skills = path.join(process.env.KB_DIR, 'skills');
  fs.mkdirSync(skills, { recursive: true });
  fs.writeFileSync(path.join(skills, 'server-hub.md'), 'learned project marker');
  await run(draft, { OLLAMA_URL: 'https://example.invalid' });
  await run(draft, { OLLAMA_MODEL: 'example:cloud' });
  await run('local agent draft crease queue Track jobs');
  assert.equal(calls, 0);
  await run(draft);
  assert.match(replies.at(-1), /unreadable checklist/);
  await run('local agent list hub');
  assert.match(replies.at(-1), /No local agents/);
  malformed = false;
  await run(draft);
  assert.ok(replies.at(-1).includes(check));
  delete require.cache[require.resolve('../tasks')];
  tasks = require('../tasks');
  await run('local agent show hub queue');
  assert.ok(replies.at(-1).includes(check));
  await run('local agent list jarvis');
  assert.match(replies.at(-1), /queue/);
  await run('local agent ask retro queue What is waiting?');
  assert.match(replies.at(-1), /No agent named/);
  await run(draft);
  assert.match(replies.at(-1), /already exists/);
  assert.equal(calls, 4);
  await run('local agent ask hub queue What if two plans are waiting?');
  assert.match(replies.at(-1), /require an explicit task ID/);
  const ledger = fs.readFileSync(path.join(home, 'hub/usage.jsonl'), 'utf8');
  assert.equal(JSON.parse(ledger).specialist, 'queue');
  assert.doesNotMatch(ledger, /learned project marker|What if two plans/);
});
