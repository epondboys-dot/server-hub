'use strict';
require('./isolate-home');
// Owner, Dec 3: "For the health command. Can we change the temperature measurements to be in Fahrenheit" was routed
// to Sixes (the last project). Talk about Jarvis himself goes to the hub unless another project is named.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');

test('messages about Jarvis himself route to the hub, even when the router model says sixes', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-route-'));
  process.env.HOME = home;
  const server = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if(req.url==='/api/show') return res.end(JSON.stringify({details:{family:'qwen'}}));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ message: { content: JSON.stringify({ intent: 'work', action: 'none', project: 'sixes', task: '', request: 'change temperatures to Fahrenheit' }) } }));
  }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(home, { recursive: true, force: true }); });
  delete require.cache[require.resolve('../tasks')];
  const tasks = require('../tasks');
  const st = tasks._test.state(); st.focus = { c: 'lax-sixes' };
  const cfg = { OLLAMA_URL: `http://127.0.0.1:${server.address().port}`, CLAUDE_BIN: '/nonexistent', CODEX_BIN: '/nonexistent' };
  const said = [];
  await tasks.converse('For the health command. Can we change the temperature measurements to be in Fahrenheit', 'o', cfg, m => { said.push(m); return Promise.resolve(); }, { channel: 'c', history: [] }).catch(() => {});
  assert.equal(st.focus.c, 'server-hub', said.join(' | '));
  assert.ok((said[0] || '').includes('On it: **hub**'), said.join(' | ')); assert.ok(!/On it: \*\*sixes/i.test(said.join(' ')));
  st.focus.c = 'lax-sixes';
  await tasks.converse('for sixes, can jarvis change the goalie clear timing', 'o', cfg, () => Promise.resolve(), { channel: 'c', history: [] }).catch(() => {});
  assert.equal(st.focus.c, 'lax-sixes'); // another project named: left alone
  await tasks.converse("Jarvis, what's next on the goalie clear?", 'o', cfg, () => Promise.resolve(), { channel: 'c', history: [] }).catch(() => {});
  assert.equal(st.focus.c, 'lax-sixes'); // addressing him by name is not about Jarvis himself
  await tasks.converse("Jarvis's health command should show the UPS runtime", 'o', cfg, () => Promise.resolve(), { channel: 'c', history: [] }).catch(() => {});
  assert.equal(st.focus.c, 'server-hub');
});
