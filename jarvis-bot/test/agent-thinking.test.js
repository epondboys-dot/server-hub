'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const agent = require('../local-agent');

test('owner thinking setting applies only outside bake-offs and accepts known levels', () => {
  assert.equal(agent.thinkFor({}), false);
  assert.equal(agent.thinkFor({ OLLAMA_AGENT_THINK: 'low' }), 'low');
  assert.equal(agent.thinkFor({ OLLAMA_AGENT_THINK: ' High ' }), 'high');
  assert.equal(agent.thinkFor({ OLLAMA_AGENT_THINK: 'off' }), false);
  assert.equal(agent.thinkFor({ OLLAMA_AGENT_THINK: 'max' }), false);
  const signal = new AbortController().signal;
  assert.equal(agent.thinkFor({ OLLAMA_AGENT_THINK: 'low', benchmarkSignal: signal }), false, 'an off trial stays off');
  assert.equal(agent.thinkFor({ benchmarkSignal: signal, benchmarkThinking: 'low' }), 'low');
});

test('a brain without thinking levels falls back to no thinking instead of failing', async t => {
  const sent = [];
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  global.fetch = async (_url, init) => {
    const body = JSON.parse(init.body); sent.push(body.think);
    if (body.think) return { ok: false, status: 400, json: async () => ({ error: 'think value "low" is not supported' }) };
    return { ok: true, status: 200, json: async () => ({ message: { content: 'ok' } }) };
  };
  const msg = await agent._test.chat({ OLLAMA_AGENT_THINK: 'low' }, [{ role: 'user', content: 'hi' }], 5000);
  assert.equal(msg.content, 'ok');
  assert.deepEqual(sent, ['low', false]);
});

test('bake-off requests never retry with a different thinking mode', async t => {
  const original = global.fetch;
  t.after(() => { global.fetch = original; });
  let calls = 0;
  global.fetch = async () => { calls++; return { ok: false, status: 400, json: async () => ({}) }; };
  const cfg = { benchmarkSignal: new AbortController().signal, benchmarkThinking: 'low' };
  await assert.rejects(agent._test.chat(cfg, [{ role: 'user', content: 'hi' }], 5000), /HTTP 400/);
  assert.equal(calls, 1);
});
