'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { command } = require('../reviewer');

function setup(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-reviewer-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  process.env.KB_DIR = path.join(home, 'knowledge');
  const replies = [];
  return { home, replies, run: arg => command(arg, async msg => { replies.push(msg); }, home),
    records: () => JSON.parse(fs.readFileSync(path.join(home, 'hub/reviewer/runs.json'), 'utf8')) };
}

function mockModel(t, predict) {
  return t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    const { messages, model } = JSON.parse(options.body);
    assert.equal(model, 'qwen3:30b');
    assert.deepEqual(messages.map(m => m.role), ['system', 'user']);
    const input = JSON.parse(messages[1].content);
    assert.deepEqual(Object.keys(input).sort(), ['contract', 'files']);
    const value = predict(input);
    return { ok: true, json: async () => ({ message: { content: JSON.stringify(value) } }) };
  });
}

test('scorecard distinguishes misses, false alarms, bad citations, and a correctly located issue', async t => {
  const { run, replies, records } = setup(t);
  const verdicts = [
    ['issue', 'return build(task);'], ['issue', 'return publish(matches[0]);'], ['clear'],
    ['clear'], ['issue', 'invented();'], ['unsure'],
    ['issue', 'assert.equal(log.at(-1), "ready");'], ['clear'], ['clear'], ['clear'],
    ['issue', 'assert.doesNotMatch(summary + footer, /[0-9]{2}:[0-9]{2}/);'],
  ];
  let n = 0;
  mockModel(t, input => {
    assert.equal(input.contract.includes('Hint:'),n>=10);
    const [verdict, evidence] = verdicts[n++];
    return { verdict, evidence, file: 'workflow.js', reason: 'Fixture prediction.' };
  });
  await run('check');
  assert.deepEqual(records()[0].counts, { located: 2, missed: 2, falseAlarms: 1, clear: 3, unsure: 2, wrongLine: 0 });
  const report = replies.at(-1);
  assert.match(report,/1\/2 pairs passed/);
  await run('last');
  assert.equal(replies.at(-1), report);
  assert.equal(n, 11);
  assert.match(report,/1\/1 correct on retry/);
  await run('details');
  assert.match(replies.at(-1), /A\. Bug located · expected issue, got issue/);
  assert.match(replies.at(-1), /B\. False alarm · expected clear, got issue/);
  assert.match(replies.at(-1), /C\. Missed bug · expected issue, got clear/);
  assert.match(replies.at(-1), /F\. Unsure · expected clear, got unsure/);
  assert.match(replies.at(-1), /G\. Bug located/);
  assert.match(replies.at(-1), /J\. Missed bug/);
  assert.equal(n, 11, 'details must not re-run the model');
});

test('a clean control false alarm and an unavailable retry do not inflate blind scores',async t=>{
  const {run,records,replies}=setup(t);
  let calls=0;
  mockModel(t,({contract})=>{
    calls++;
    if(calls===11)throw Error('fixture unavailable');
    if(calls===7||calls===9)return {verdict:'issue',evidence:'assert.equal(log.at(-1), "ready");',file:'workflow.js',reason:'Check log.'};
    if(calls===10)return {verdict:'issue',evidence:'assert.doesNotMatch(summary + footer, /[0-9]{2}:[0-9]{2}/);',file:'workflow.js',reason:'Scope.'};
    return {verdict:'clear',reason:contract};
  });
  await run('check');
  const r=records()[0];
  assert.equal(calls,11);
  assert.equal(r.coaching[0].id,'I');
  assert.equal(r.coaching[0].available,false);
  assert.equal(r.counts.falseAlarms,1);
  assert.match(replies.at(-1),/1 unavailable/);
});

test('details recalls older v1 cases after a task review', async t => {
  const { home, replies, run } = setup(t);
  await run('details');
  assert.match(replies.at(-1), /No completed practice check/);
  const dir = path.join(home, 'hub/reviewer');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'runs.json'), JSON.stringify([
    { kind: 'check', model: 'legacy', version: 1, at: 'previous run', results: [
      { id: 'C', result: { verdict: 'clear', reason: 'Fixture prediction.' }, score: 'missed' },
    ] }, { kind: 'task', id: 'T43' },
  ]));
  await run('details');
  assert.match(replies.at(-1), /legacy · v1 · previous run/);
  assert.match(replies.at(-1), /expected issue, got clear\. A missing file/);
});

test('a missing model on retry reports the final error and the case that stopped', async t => {
  const { run, replies } = setup(t);
  let calls = 0;
  t.mock.method(global, 'setTimeout', fn => { fn(); return 0; });
  t.mock.method(global, 'fetch', async url => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const first = ++calls === 1;
    return { ok: false, status: first ? 500 : 404, text: async () => JSON.stringify({ error: first ? 'token repeat limit reached' : 'model not found' }) };
  });
  await run('check');
  assert.equal(calls, 2);
  assert.match(replies.at(-1), /Case A stopped after 0\/10 completed.*HTTP 404.*model not found/);
});

test('real task review pins the local branch, omits unrelated files and leaves the worktree unchanged', async t => {
  const { home, run, replies, records } = setup(t);
  const repo = path.join(home, 'projects/server-hub');
  const bot = path.join(repo, 'jarvis-bot');
  fs.mkdirSync(bot, { recursive: true });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@localhost',
    '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(bot, 'tasks.js'), 'function approve() {}\n');
  git('add', '.'); git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  git('checkout', '-qb', 'jarvis/T7');
  fs.writeFileSync(path.join(bot, 'tasks.js'), 'function approve() { return build(); }\n');
  fs.writeFileSync(path.join(repo, 'notes.txt'), 'private fixture marker');
  git('add', '.'); git('commit', '-qm', 'candidate');
  const head = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(bot, 'tasks.js'), 'uncommitted fixture marker\n');
  const before = git('status', '--porcelain');
  const dir = path.join(home, 'hub/tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks.json'), JSON.stringify({ tasks: {
    T7: { repo: 'server-hub', base, request: 'Wait for approval' }, T8: { repo: 'the-crease', base },
  } }));
  const mock = mockModel(t, input => {
    assert.equal(input.files.length, 1);
    assert.doesNotMatch(input.files[0].patch, /fixture marker/);
    return { verdict: 'issue', reason: 'This starts a build immediately.', file: 'jarvis-bot/tasks.js', evidence: 'function approve() { return build(); }' };
  });
  await run('T7');
  const [record] = records();
  assert.equal(record.base, base);
  assert.equal(record.head, head);
  assert.equal(record.omitted,1);
  assert.match(replies.at(-1),/Outside review scope: 1/);
  assert.equal(record.result.verdict, 'issue');
  assert.match(replies.at(-1), new RegExp('reviewer rate ' + record.runId));
  await run(`rate ${record.runId} clear ignored`);
  assert.match(replies.at(-1), /Choose caught or false-alarm or missed/);
  await run(`rate ${record.runId} caught The Export test failed on this commit.`);
  const feedbackFile = path.join(home, 'hub/reviewer/feedback.json');
  const feedback = () => JSON.parse(fs.readFileSync(feedbackFile, 'utf8'));
  assert.equal(feedback()[0].note, 'The Export test failed on this commit.');
  assert.equal(feedback()[0].review.head, head);
  await run('progress');
  assert.match(replies.at(-1), /Bugs caught: 1/);
  await run(`rate ${record.runId} false-alarm Retest showed the helper checks approval.`);
  await run('progress');
  assert.match(replies.at(-1), /1 across 1 distinct commits/);
  assert.match(replies.at(-1), /False alarms: 1/);
  assert.equal(feedback().length, 1);
  assert.equal(git('status', '--porcelain'), before);
  await run('T8');
  assert.match(replies.at(-1), /Choose a hub coding task/);
  assert.deepEqual(mock.mock.calls.map(c=>new URL(c.arguments[0]).pathname),['/api/show','/api/chat']);
  assert.equal(records().length, 1);
});

test('Hub test review masks identifiers, excludes private data and refuses partial clearance', async t => {
  const {home,run,replies,records}=setup(t);
  const repo=path.join(home,'projects/server-hub'),dir=path.join(repo,'jarvis-bot/test');
  fs.mkdirSync(dir,{recursive:true});
  const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@localhost',
    '-c','commit.gpgsign=false',...args],{cwd:repo,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','-q');git('commit','--allow-empty','-qm','base');
  const base=git('rev-parse','HEAD');
  git('checkout','-qb','jarvis/T89');
  const taskDir=path.join(home,'hub/tasks');
  fs.mkdirSync(taskDir,{recursive:true});
  const save=opts=>fs.writeFileSync(path.join(taskDir,'tasks.json'),JSON.stringify({
    tasks:{T89:{repo:'server-hub',base,request:'Check job labels',...opts}}}));
  const id='9'.repeat(18),email='tester@example.org';
  fs.writeFileSync(path.join(dir,'brain-runtime.test.js'),'assert.ok(reply);\n// '+id+' '+email+'\n');
  const commit=()=>{git('add','.');git('commit','-qm','test');};
  commit();
  let calls=0;
  mockModel(t,input=>{
    calls++;
    assert.match(input.contract,/fresh response/);
    assert.deepEqual(input.files.map(f=>f.file),['jarvis-bot/test/brain-runtime.test.js']);
    assert.match(input.files[0].patch,/\[id\] \[email\]/);
    assert.doesNotMatch(JSON.stringify(input),/private fixture|Bridges/);
    return {verdict:'clear',reason:'Checked '+email};
  });
  save({training:'off'});await run('T89');
  assert.equal(calls,0);assert.match(replies.at(-1),/outside private Hub/);
  assert.match(replies.at(-1),/Learning is disabled.*No patch read/);
  save({request:'Bridges private fixture'});await run('T89');
  assert.equal(calls,0);assert.match(replies.at(-1),/private learning checks/);
  assert.doesNotMatch(replies.at(-1),/Bridges|fixture/);
  assert.ok(!fs.existsSync(path.join(home,'hub/reviewer/runs.json')));
  save({});await run('T89');
  const first=records()[0];
  assert.equal(first.result.verdict,'clear');assert.equal(first.omitted,0);
  assert.ok(!JSON.stringify(first).includes(email));
  await run('rate '+first.runId+' clear Bridges private fixture');
  assert.match(replies.at(-1),/specific to this Hub/);
  await run('progress');assert.match(replies.at(-1),/No owner-checked/);
  await run('rate '+first.runId+' clear Confirmed by '+email);
  const saved=fs.readFileSync(path.join(home,'hub/reviewer/feedback.json'),'utf8');
  assert.ok(!saved.includes(email));assert.match(saved,/Confirmed by \[email\]/);
  fs.writeFileSync(path.join(dir,'other.test.js'),'private fixture');
  fs.writeFileSync(path.join(dir,'brain-jobs.test.js'),'// Bridges private fixture\n');
  commit();await run('T89');
  assert.equal(records()[1].result.verdict,'unsure');
  assert.equal(records()[1].omitted,2);
  assert.match(replies.at(-1),/Outside review scope: 2/);
  fs.writeFileSync(path.join(dir,'brain-runtime.test.js'),'x'.repeat(24001));commit();
  await run('T89');assert.match(replies.at(-1),/too large/);assert.equal(calls,2);
});

test('an Ollama server error is retried once and its message is shown', async t => {
  const { run, replies } = setup(t);
  let calls = 0;
  t.mock.method(global, 'setTimeout', (fn) => { fn(); return 0; });
  t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    calls++;
    assert.equal(JSON.parse(options.body).model, 'qwen3:30b');
    return { ok: false, status: 500, text: async () => JSON.stringify({ error: 'model requires more system memory (20 GiB) than is available (12 GiB)' }) };
  });
  await run('check');
  assert.equal(calls, 2);
  assert.match(replies.at(-1), /HTTP 500 for qwen3:30b: model requires more system memory/);
  assert.match(replies.at(-1), /try again in a few minutes/);
});

test('a model that loops on one example counts it as unsure and keeps going', async t => {
  const { run, replies } = setup(t);
  let calls = 0;
  t.mock.method(global, 'setTimeout', (fn) => { fn(); return 0; });
  t.mock.method(global, 'fetch', async (url, options) => {
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(typeof body.format, 'object');
    if (calls <= 2) return { ok: false, status: 500, text: async () => JSON.stringify({ error: 'prediction aborted, token repeat limit reached' }) };
    return { ok: true, json: async () => ({ message: { content: JSON.stringify({ verdict: 'clear', reason: 'Looks fine.' }) } }) };
  });
  await run('check');
  assert.equal(calls, 13);
  assert.match(replies.at(-1), /1 unsure/);
});
