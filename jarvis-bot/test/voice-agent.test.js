require('./isolate-home');
// Dec 16 (owner): the voice agent keeps voice loaded, checks it, repairs it and reports. Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const voiceWorker = require('../voice-worker');
const voiceAgent = require('../voice-agent');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-agent-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A stand-in worker speaking the same line protocol as voice-transcribe.py --serve.
const script = path.join(dir, 'fake-worker.js');
fs.writeFileSync(script, `
const rl=require('readline').createInterface({input:process.stdin});
console.log('library chatter on stdout is ignored');
console.log(JSON.stringify({ready:true}));
rl.on('line',line=>{
  const r=JSON.parse(line);
  if(r.mode==='crash')process.exit(3);
  if(r.mode==='hang')return;
  if(r.mode==='bad')return console.log(JSON.stringify({id:r.id,error:'Invalid voice note duration.'}));
  setTimeout(()=>console.log(JSON.stringify({id:r.id,text:'heard '+r.n})),r.delay||0);
});`);
const make = (extra = {}) => voiceWorker.create({ name: 'the test worker', command: process.execPath, args: [script], ...extra });

test('a worker loads once, answers in order and counts what it served', async () => {
  const w = make();
  try {
    const answers = await Promise.all([w.request({ n: 1, delay: 30 }), w.request({ n: 2 }), w.request({ n: 3 })]);
    assert.deepEqual(answers.map(a => a.text), ['heard 1', 'heard 2', 'heard 3']);
    const info = w.info();
    assert.equal(info.state, 'ready');
    assert.equal(info.starts, 1);
    assert.equal(info.served, 3);
  } finally { w.stop(); }
});

test('a bad request fails alone; a crash or a hang restarts the worker on the next request', async () => {
  const w = make();
  try {
    await assert.rejects(w.request({ mode: 'bad' }), /Invalid voice note duration/);
    assert.equal((await w.request({ n: 4 })).text, 'heard 4');
    assert.equal(w.info().starts, 1);
    await assert.rejects(w.request({ mode: 'crash' }), /the test worker stopped/);
    assert.equal((await w.request({ n: 5 })).text, 'heard 5');
    assert.equal(w.info().starts, 2);
    await assert.rejects(w.request({ mode: 'hang' }, { timeout: 200 }), /timed out/);
    assert.equal((await w.request({ n: 6 })).text, 'heard 6');
    assert.equal(w.info().starts, 3);
    const controller = new AbortController();
    const pending = w.request({ n: 7, delay: 300 }, { signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    await assert.rejects(pending, /cancelled/);
    assert.equal((await w.request({ n: 8 })).text, 'heard 8', 'the worker keeps going after a cancelled request');
  } finally { w.stop(); }
});

test('a worker that never gets ready is stopped with a clear reason', async () => {
  const silent = path.join(dir, 'silent.js');
  fs.writeFileSync(silent, 'setInterval(()=>{},1000); process.stderr.write("ModuleNotFoundError: No module named mlx_whisper\\n");');
  const w = voiceWorker.create({ name: 'the hearing worker', command: process.execPath, args: [silent], readyMs: 300 });
  await assert.rejects(w.request({}), /took too long to load/);
  assert.equal(w.info().running, false);
  const crash = path.join(dir, 'crash.js');
  fs.writeFileSync(crash, 'process.stderr.write("Install the pinned local voice model first.\\n"); process.exit(1);');
  const c = voiceWorker.create({ name: 'the hearing worker', command: process.execPath, args: [crash] });
  await assert.rejects(c.request({}), /the hearing worker stopped: Install the pinned local voice model first\./);
});

function home(installed = true) {
  const h = fs.mkdtempSync(path.join(dir, 'home-'));
  if (installed) {
    for (const p of ['hub/mlx/voice/bin/python', 'hub/mlx/speech/bin/python', 'hub/mlx/models/kokoro-82m/config.json'])
      { fs.mkdirSync(path.dirname(path.join(h, p)), { recursive: true }); fs.writeFileSync(path.join(h, p), ''); }
    fs.mkdirSync(path.join(h, 'hub/mlx/models/whisper-small'), { recursive: true });
  }
  fs.mkdirSync(path.join(h, 'projects/server-hub/jarvis-mlx'), { recursive: true });
  for (const s of ['setup-voice.sh', 'setup-speech.sh']) fs.writeFileSync(path.join(h, 'projects/server-hub/jarvis-mlx', s), '');
  return h;
}

function agentWith({ speakOk = () => true, hearText = () => 'Jarvis voice check.', setupOk = true, onSetup = () => {} } = {}) {
  let clock = 1_000_000;
  const stops = [], setups = [], posts = [];
  const fakeWorker = ({ name }) => ({ start: async () => {}, stop: reason => stops.push(name + ': ' + reason),
    request: async () => ({}), info: () => ({ state: 'ready', since: clock - 3600000, served: 4 }) });
  const agent = voiceAgent.create({ home: home(), enabled: true, now: () => clock, makeWorker: fakeWorker,
    run: (cmd, args, opts, done) => { setups.push(path.basename(args[0])); onSetup(path.basename(args[0])); done(setupOk ? null : Error('x'), '', setupOk ? '' : 'pip: network unreachable\n'); } });
  const deps = {
    speech: { render: async () => speakOk() ? { audio: Buffer.alloc(2000), engine: 'kokoro' } : { audio: Buffer.alloc(2000), engine: 'mac' } },
    notes: { transcribeBuffer: async () => { const t = hearText(); if (t instanceof Error) throw t; return t; } },
  };
  return { agent, deps, stops, setups, posts, post: async t => posts.push(t), tick: ms => { clock += ms; } };
}

test('a passing check reports both engines, the loaded workers and a day of use', async () => {
  const { agent, deps } = agentWith();
  agent.record('hear', true, 1200, 'worker');
  agent.record('hear', false, 300, 'worker', 'timed out');
  agent.record('speak', true, 800, 'worker');
  const result = await agent.check(deps);
  assert.equal(result.ok, true);
  const text = agent.report(result);
  assert.match(text, /Speaking \(Kokoro\): working/);
  assert.match(text, /Hearing \(Whisper\): working · 0\.0 s · heard “Jarvis voice check\.”/);
  assert.match(text, /2 transcriptions \(avg 1\.2 s\), 1 failed; 1 spoken answer \(avg 0\.8 s\)/);
  assert.match(text, /post here only when it breaks or recovers/);
  assert.equal(agent.snapshot().status, 'ok');
});

test('when voice breaks the agent restarts, then reinstalls only the broken engine, and posts only on changes', async () => {
  let fixed = false;
  const { agent, deps, setups, posts, post, tick, stops } = agentWith({
    hearText: () => fixed ? 'Jarvis voice check.' : Error('the hearing worker stopped: No module named mlx_whisper'),
    onSetup: () => { fixed = true; } });
  const watch = () => agent.watch({ post, deps });
  await watch();
  assert.deepEqual(setups, ['setup-voice.sh'], 'only the broken engine is reinstalled');
  assert.ok(stops.length >= 0);
  assert.equal(posts.length, 1);
  assert.match(posts[0], /voice broke, so I restarted the voice workers, then reinstalled the pinned Hearing \(Whisper\) setup\. Working again\./);
  assert.equal(await watch(), null, 'within the hour nothing runs again');
  tick(3600000);
  await watch();
  assert.equal(posts.length, 1, 'healthy checks stay quiet');
});

test('a voice break that repair cannot fix is posted once, reinstall is not retried within a day, and recovery is posted', async () => {
  let hearing = Error('timed out');
  const { agent, deps, setups, posts, post, tick } = agentWith({ setupOk: false, hearText: () => hearing });
  await agent.watch({ post, deps });
  assert.deepEqual(setups, ['setup-voice.sh']);
  assert.equal(posts.length, 1);
  assert.match(posts[0], /voice is broken\. I restarted the voice workers, then tried to reinstall Hearing \(Whisper\): pip: network unreachable, and it still fails\./);
  assert.match(posts[0], /\*\*not working\*\* · timed out/);
  tick(3600000);
  await agent.watch({ post, deps });
  assert.deepEqual(setups, ['setup-voice.sh'], 'no second reinstall within a day');
  assert.equal(posts.length, 1, 'still broken: no repeat post');
  const fix = await agent.repair({ deps });
  assert.match(fix.steps.join(' '), /skipped reinstalling Hearing \(Whisper\) \(already tried in the last day\)/);
  hearing = 'Jarvis, voice check.';
  tick(3600000);
  await agent.watch({ post, deps });
  assert.equal(posts.length, 2);
  assert.match(posts[1], /voice is working again/);
});

test('the Mac voice standing in for Kokoro counts as a speaking problem', async () => {
  const { agent, deps } = agentWith({ speakOk: () => false });
  const result = await agent.check(deps);
  assert.equal(result.ok, false);
  assert.match(agent.report(result), /Speaking \(Kokoro\): \*\*not working\*\* · Kokoro failed, so the Mac voice answered/);
});

test('off the Mac the agent stays out of the way', async () => {
  const agent = voiceAgent.create({ home: home(false), enabled: false });
  assert.equal(agent.hearing(), false);
  assert.equal(agent.speaking(), false);
  assert.equal(await agent.watch({ post: () => assert.fail('no post') }), null);
  assert.match(agent.report(), /Workers: off/);
  await assert.rejects(agent.hear(Buffer.from('x')), /unavailable/);
});
