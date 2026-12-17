'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('project defaults route real look and local ask commands and keep specialist results scoped', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-default-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.HOME = process.env.USERPROFILE = home;
  process.env.KB_DIR = path.join(home, 'kb');
  const repo = path.join(home, 'projects/server-hub');
  fs.mkdirSync(repo, { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'pipe' });
  git('init', '-b', 'main');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@localhost', 'commit', '--allow-empty', '-m', 'fixture');
  git('remote', 'add', 'origin', '.');
  fs.mkdirSync(path.join(home, 'projects/retro-game-platform/.git'), { recursive: true });
  const stateDir = path.join(home, 'hub/tasks');
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(path.join(stateDir, 'tasks.json'), JSON.stringify({ next: 1, tasks: {}, specialists: [
    { repo: 'server-hub', name: 'queue', checks: ['Read the queue.'] },
    { repo: 'server-hub', name: 'docs', checks: ['Read the docs.'] },
    { repo: 'retro-game-platform', name: 'queue', checks: ['Read retro docs.'] },
  ] }));
  let tasks = require('../tasks');
  t.mock.method(require('../knowledge'), 'contextFor', async () => 'Knowledge for hub.');
  const cfg = { CLAUDE_BIN: path.join(home, 'absent-claude'), CODEX_BIN: path.join(home, 'absent-codex') };
  let confident = true;
  const calls = [], replies = [];
  t.mock.method(require('../local-agent'), 'ask', async (config, args) => {
    calls.push({ config, args });
    return { confident, text: 'Mock result based on README.md.', rounds: 2, ms: 15, model: config.OLLAMA_AGENT_MODEL };
  });
  const reply = msg => replies.push(msg);
  const local = async msg => { await tasks.localQuestion(msg, cfg, reply); return replies.at(-1); };
  const look = async msg => { await tasks.handle(msg, 'owner', cfg, reply, { channel: 'test' }); return replies.at(-1); };
  assert.match(await local('local agent use hub missing'), /No agent named/);
  assert.match(await local('local agent use jarvis queue'), /now use queue/);
  assert.match(await local('local agent list hub'), /queue \(default\)/);
  delete require.cache[require.resolve('../tasks')];
  tasks = require('../tasks');
  const first = await look('look hub How does approval work?');
  assert.match(first, /local specialist queue/);
  assert.match(calls.at(-1).args.knowledge, /Knowledge for hub/);
  assert.deepEqual(calls.at(-1).args.checks, ['Read the queue.']);
  assert.equal(calls.at(-1).config.OLLAMA_AGENT_MODEL,'qwen3:30b');
  const id = first.match(/local agent rate ([a-f0-9]{12})/)[1];
  assert.match(await local(`local agent rate ${id} correct Approval is explicit.`), /Recorded correct/);
  await local('local ask hub What is queued?');
  assert.match(calls.at(-1).args.knowledge, /Approval is explicit/);
  await local('local ask retro What is queued?');
  assert.equal(calls.at(-1).args.checks, undefined);
  await local('local agent ask hub docs Is it documented?');
  assert.deepEqual(calls.at(-1).args.checks, ['Read the docs.']);
  confident = false;
  assert.match(await local('local ask hub What changed?'), /could not verify/);
  await look('look hub What changed?');
  assert.ok(replies.some(s => /wasn't sure.*asking Claude Code/.test(s)));
  const total = calls.length;
  await look('look hub --codex What changed?');
  assert.equal(calls.length, total);
  assert.match(await local('local agent results hub queue'), /4 questions, 2 answered, 2 unsure, 0 errors.*\nOwner checked 1 of 2 answers: 1 correct, 0 wrong/);
  assert.match(await local('local agent results retro queue'), /0 questions/);
  await local('local agent reset hub');
  const report=await local('local results');
  assert.match(report,/1\/2 answered locally/);
  assert.match(report,/0\/1 handoffs answered/);
  assert.doesNotMatch(report,/approval work|What changed|README/);
  await local('local ask hub What changed?');
  assert.equal(calls.at(-1).args.checks, undefined);
  assert.doesNotMatch(await local('local agent list hub'), /\(default\)/);
  for(const phase of ['knowledge','model']){
    let paid=0;
    tasks._test.hooks.runAuto=async()=>{paid++;throw Error('unexpected handoff');};
    const stop=async signal=>{
      const id='T'+(tasks._test.state().next-1);
      await tasks.handle('cancel '+id,'owner',cfg,reply,{channel:'test'});
      assert.ok(signal.aborted);
      signal.throwIfAborted();
    };
    t.mock.method(require('../knowledge'),'contextFor',async(q,k,f,p,signal)=>phase==='knowledge'?stop(signal):'');
    t.mock.method(require('../local-agent'),'ask',async config=>stop(config.researchSignal));
    assert.match(await look('look hub Check the test path'),/Nothing else was started/);
    assert.equal(paid,0);
    assert.match(await local('local results'),/1\/2 answered locally/);
  }
});
