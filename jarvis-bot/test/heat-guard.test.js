'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const heat = require('../heat-guard');

const MIN = 60e3;
// One reading a minute, `temps` in °C, oldest first, ending at `end`.
const series = (temps, end, extra = {}) => temps.map((t, i) => ({ at: end - (temps.length - 1 - i) * MIN, cpu: t - 10, gpu: t, state: 0, throttled: false, ...extra }));

test('one hot spike is not a level; heat that lasts is', () => {
  const now = Date.parse('2026-12-16T22:00:00Z');
  assert.equal(heat.judge(series([60, 60, 99], now), now, 0).level, 0);
  assert.equal(heat.judge(series([91, 91, 92, 93], now), now, 0).level, 1);
  assert.equal(heat.judge(series([98, 98, 99], now), now, 0).level, 2);
  assert.equal(heat.judge(series([105, 106], now), now, 0).level, 3);
});

test("macOS's own heat state and throttling count right away", () => {
  const now = Date.now();
  assert.equal(heat.judge(series([50], now, { state: 1 }), now, 0).level, 1);
  assert.equal(heat.judge(series([50], now, { state: 2 }), now, 0).level, 2);
  assert.equal(heat.judge(series([50], now, { state: 3 }), now, 0).level, 3);
  assert.equal(heat.judge(series([50], now, { throttled: true }), now, 0).level, 2);
});

test('levels step down one at a time, only after 10 cool minutes', () => {
  const now = Date.now();
  assert.equal(heat.judge(series([80, 80, 80], now), now, 2).level, 2, 'too soon');
  assert.equal(heat.judge(series(Array(12).fill(93), now), now, 2).level, 2, 'not 5°C under the hot limit');
  assert.equal(heat.judge(series(Array(12).fill(80), now), now, 2).level, 1);
  assert.equal(heat.judge(series(Array(12).fill(80), now), now, 1).level, 0);
});

function guard(readings, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heat-'));
  let t = Date.parse('2026-12-16T22:00:00Z'), i = 0;
  const changes = [];
  const g = heat.create({ file: path.join(dir, 'heat.json'), log: path.join(dir, 'log.jsonl'), now: () => t,
    sample: async at => ({ at, cpu: null, gpu: readings[Math.min(i++, readings.length - 1)], state: 0, throttled: false }),
    onChange: async c => { changes.push(c); }, ...extra });
  return { g, changes, dir, step: async () => { const r = await g.tick(); t += MIN; return r; } };
}

test('warm holds background work, hot also Autopilot, emergency everything until the owner resumes', async () => {
  const { g, changes, step, dir } = guard([92, 92, 92, 92, 98, 98, 98, 106, 106, 80]);
  for (let k = 0; k < 4; k++) await step();
  assert.equal(g.status().level, 'warm');
  assert.ok(g.blocks('background') && !g.blocks('autopilot'));
  for (let k = 0; k < 3; k++) await step();
  assert.equal(g.status().level, 'hot');
  assert.ok(g.blocks('autopilot') && !g.blocks('builds') && !g.blocks('local-ai'));
  await step(); await step();
  assert.equal(g.status().level, 'emergency');
  assert.ok(g.blocks('builds') && g.blocks('local-ai') && g.blocks('voice'));
  assert.deepEqual(changes.map(c => c.to), [1, 2, 3]);
  assert.equal(g.resume().ok, false, 'still too hot');
  // Cools for 10+ minutes: the level falls, but the hold stays until `heat resume`.
  for (let k = 0; k < 40; k++) await step();
  assert.equal(g.status().level, 'normal');
  assert.ok(g.blocks('builds'), 'hold stays after cooling');
  const r = g.resume();
  assert.ok(r.ok);
  assert.ok(!g.blocks('background'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'heat.json'), 'utf8')).hold, false);
});

test('the emergency hold survives a restart', async () => {
  const { g, dir, step } = guard([106, 106, 106]);
  await step(); await step();
  assert.ok(g.status().hold);
  const again = heat.create({ file: path.join(dir, 'heat.json'), log: path.join(dir, 'log.jsonl'), sample: async at => ({ at, gpu: 50 }) });
  assert.ok(again.blocks('builds'));
});

test('another process (nightly learning) reads the level, or takes its own reading when the file is stale', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heat-')), file = path.join(dir, 'heat.json');
  fs.writeFileSync(file, JSON.stringify({ at: Date.now(), level: 'warm', hold: false }));
  assert.equal(await heat.currentLevel({ file, sample: async () => { throw Error('should not sample'); } }), 1);
  fs.writeFileSync(file, JSON.stringify({ at: Date.now() - 10 * MIN, level: 'normal' }));
  assert.equal(await heat.currentLevel({ file, sample: async at => ({ at, cpu: 70, gpu: 99, state: 0 }) }), 2);
});

test('in an emergency, local AI calls are refused and calls in flight are aborted; other requests pass', async () => {
  const realFetch = globalThis.fetch;
  let blocked = false;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push(String(url));
    if (/api\/chat/.test(url)) return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason)));
    return { ok: true };
  };
  try {
    heat.guardFetch({ blocks: kind => blocked && kind === 'local-ai' }, 'http://127.0.0.1:11434');
    const pending = fetch('http://127.0.0.1:11434/api/chat', { method: 'POST' });
    await new Promise(r => setImmediate(r));
    assert.equal(heat.abortLocal(), 1);
    await assert.rejects(pending, /cooling down/);
    blocked = true;
    await assert.rejects(fetch('http://127.0.0.1:11434/api/generate', { method: 'POST' }), /cooling down/);
    assert.ok((await fetch('https://example.com/x')).ok, 'other hosts are untouched');
    assert.ok((await fetch('http://127.0.0.1:11434/api/ps')).ok, 'reading what is loaded still works');
  } finally { globalThis.fetch = realFetch; }
});

test('health stops alerting on Jarvis temperatures once the heat guard owns them', () => {
  const health = require('../health');
  const res = { machines: [{ name: 'Jarvis', readings: [{ key: 'jarvis.gpuTemp', label: 'GPU temp', value: '193°F', level: 'warn' }] }] };
  heat.setShared(null);
  assert.equal(health.alerts(res).length, 1);
  heat.setShared({ blocks: () => false, status: () => ({ effective: 'normal', paused: [] }), line: () => '🟢 normal' });
  const res2 = { machines: [{ name: 'Jarvis', readings: [{ key: 'jarvis.cpuTemp', label: 'CPU temp', value: '200°F', level: 'warn' }] }] };
  assert.equal(health.alerts(res2).filter(l => /CPU temp/.test(l)).length, 0);
  heat.setShared(null);
  assert.equal(health._test.T({}).gpuWarn, 90);
});

test('heat resume from the brain is held for Discord', () => {
  const { HELD } = require('../brain-relay');
  assert.ok(HELD.test('heat resume'));
  assert.ok(!HELD.test('heat'));
});
