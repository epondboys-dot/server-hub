'use strict';
require('./isolate-home');
// Dec 7: a clarifying question must be answered by the person it was asked of, a bare "yes" must not approve some
// other waiting plan, and the answer is read together with the original message.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');

test('clarifying questions: per person, "yes" is not an answer, and the answer joins the original message', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-clarify-'));
  process.env.HOME = home;
  const answers = [], seen = [];
  const server = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if(req.url==='/api/show') return res.end(JSON.stringify({details:{family:'qwen'}}));
    seen.push(b);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ message: { content: JSON.stringify(answers.shift() || { intent: 'chat', action: 'none', project: 'none', request: '' }) } }));
  }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(home, { recursive: true, force: true }); });
  delete require.cache[require.resolve('../tasks')];
  const tasks = require('../tasks');
  const cfg = { OLLAMA_URL: `http://127.0.0.1:${server.address().port}`, CLAUDE_BIN: '/nonexistent', CODEX_BIN: '/nonexistent' };
  const said = [];
  const say = m => { said.push(m); return Promise.resolve(); };
  const ctxOf = userId => ({ channel: 'c', userId, history: [] });

  // 1. A chat-labelled but ambiguous message still gets its question asked.
  answers.push({ intent: 'chat', action: 'none', project: 'none', request: 'restart it', clarify: 'Restart Jarvis or the PA PC?' });
  assert.equal(await tasks.converse('restart it', 'o', cfg, say, ctxOf('o')), true);
  assert.equal(said.at(-1), 'Restart Jarvis or the PA PC?');

  // 2. A bare "yes" from the person asked is not taken as an answer (and approves nothing); no model call is made.
  const calls = seen.length;
  await tasks.converse('yes', 'o', cfg, say, ctxOf('o'));
  assert.match(said.at(-1), /answer the clarification/i);
  assert.equal(seen.length, calls);

  // 3. Someone else talking in the channel does not use up the owner's question.
  answers.push({ intent: 'chat', action: 'none', project: 'none', request: 'hi' });
  await tasks.converse('hi there', 'x', cfg, say, ctxOf('x')).catch(() => {});
  assert.ok(!seen.at(-1).includes('owner answered'));

  // 4. The owner's answer is read together with the original message. Even if the model would like to ask again,
  //    a clear route goes ahead rather than looping.
  answers.push({ intent: 'look', action: 'none', project: 'hub', request: 'how to restart the PA PC', clarify: 'Which one?' });
  await tasks.converse('the PA PC', 'o', cfg, say, ctxOf('o')).catch(() => {});
  assert.ok(seen.at(-1).includes('restart it (to the question \\"Restart Jarvis or the PA PC?\\" the owner answered: the PA PC)'), seen.at(-1).slice(-400));
  assert.ok(!said.some(m => m === 'Which one?' || /still cannot tell/i.test(m)), said.join(' | '));

  // 5. If the answer still leaves nothing to do, Jarvis says so once instead of asking forever.
  answers.push({ intent: 'chat', action: 'none', project: 'none', request: 'do the thing', clarify: 'Which thing?' });
  await tasks.converse('do the thing', 'o', cfg, say, ctxOf('o'));
  answers.push({ intent: 'chat', action: 'none', project: 'none', request: '', clarify: 'Which thing?' });
  await tasks.converse('you know', 'o', cfg, say, ctxOf('o'));
  assert.match(said.at(-1), /still cannot tell/i);

  // 6. "never mind" drops the question.
  answers.push({ intent: 'chat', action: 'none', project: 'none', request: 'fix it', clarify: 'Fix what?' });
  await tasks.converse('fix it', 'o', cfg, say, ctxOf('o'));
  await tasks.converse('never mind', 'o', cfg, say, ctxOf('o'));
  assert.equal(said.at(-1), 'Dropped that question.');
});
