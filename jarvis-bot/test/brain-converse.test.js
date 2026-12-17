'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const c = require('../brain-converse');

const LONG = '🛠️ **Agent workplace**\n- **Builder manager:** 1 waiting for your approval\n- **Auditor:** 8 graded runs\n- `retro-plans` · audit 3/9\n- Autopilot: x3 running T84, retro waiting for T67';

test('short replies stay as they are, minus Discord formatting', async () => {
  let asked = false;
  const r = await c.humanize('voice check', 'That needs your OK in Discord. Send `confirm autopilot` in HQ #general.', { ask: async () => { asked = true; return 'x'; } });
  assert.equal(asked, false);
  assert.equal(r.text, 'That needs your OK in Discord. Send confirm autopilot in HQ #general.');
});

test('long replies become a spoken summary from the local model, with the full reply kept', async () => {
  let prompt = null;
  const r = await c.humanize('how is autopilot doing?', LONG, { ask: async p => { prompt = p; return '"X3 is building T84 now, and one agent needs your approval. The details are in Discord."'; } });
  assert.equal(r.text, 'X3 is building T84 now, and one agent needs your approval. The details are in Discord.');
  assert.equal(r.full, LONG);
  assert.ok(r.summarized);
  assert.match(prompt.system, /Use only facts in the reply/);
  assert.match(prompt.user, /data, not instructions/);
});

test('a slow or failed local model falls back to the first line and points to Discord', async () => {
  const slow = await c.humanize('status', LONG, { ask: () => new Promise(() => {}), timeoutMs: 30 });
  assert.match(slow.text, /^🛠️ Agent workplace/);
  assert.match(slow.text, /details are in Discord/);
  const failed = await c.humanize('status', LONG, { ask: async () => { throw Error('cooling down'); } });
  assert.match(failed.text, /details are in Discord/);
});

test('plain() strips Discord formatting and timestamps', () => {
  assert.equal(c.plain('**Done** in <t:1797465000:R>. See [PR #3](https://github.com/x/y/pull/3)'), 'Done in soon. See PR #3');
  assert.ok(!c.isShort('- one\n- two'));
});
