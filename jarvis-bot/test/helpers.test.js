require('./isolate-home');
// Pure helpers behind plain-words choices, error messages, the daily digest and machine health.
// Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-helpers-'));
process.env.HOME = home; process.env.USERPROFILE = home;
const tasks = require('../tasks');
const health = require('../health');
const { modelSlug, parseChoice, short, plainError, attention, state } = tasks._test;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('model names in plain words become the names the tools expect', () => {
  assert.equal(modelSlug('codex', 'Astra 6'), 'gpt-6-astra');
  assert.equal(modelSlug('codex', 'GPT-6 Astra'), 'gpt-6-astra');
  assert.equal(modelSlug('codex', 'sol 6.2'), 'gpt-6.2-sol');
  assert.equal(modelSlug('codex', 'terra 6.1'), 'gpt-6.1-terra');
  assert.equal(modelSlug('codex', 'gpt-5.6-luna'), 'gpt-5.6-luna');
  assert.equal(modelSlug('claude', 'Opus'), 'opus');
  assert.equal(modelSlug('codex', ''), null);
});

test('agent, model and effort are read from a sentence', () => {
  assert.deepEqual(parseChoice('for sixes use codex model astra 6 on medium effort'), { agent: 'codex', model: 'astra 6', tier: 'mid' });
  assert.deepEqual(parseChoice('claude high effort'), { agent: 'claude', model: null, tier: 'top' });
  assert.deepEqual(parseChoice('codex light'), { agent: 'codex', model: null, tier: 'light' });
  assert.deepEqual(parseChoice('just do it'), { agent: null, model: null, tier: null });
});

test('shortened text never leaves a code span or bold open', () => {
  const s = short('restart only with `control-center/start.sh` please and more words here', 30);
  assert.equal((s.match(/`/g) || []).length % 2, 0);
  assert.ok(s.endsWith('…'));
  assert.equal(short('tiny', 30), 'tiny');
  const b = short('see **bold words that go on** ok', 14);
  assert.equal((b.match(/\*\*/g) || []).length % 2, 0);
});

test('technical errors become plain sentences', () => {
  assert.match(plainError(new Error('ssh: connect to host 10.10.10.87 port 22: Operation timed out'), 'the PA PC'), /couldn't reach the PA PC/);
  assert.match(plainError(new Error('GitHub 401: Bad credentials')), /token/);
  assert.match(plainError(new Error('GitHub 403: Resource not accessible by personal access token')), /isn't allowed/);
  assert.match(plainError(new Error('GitHub 409: merge conflict')), /conflicts/);
  assert.equal(plainError(new Error('something odd')), 'something odd');
});

test('"what needs me" hides tasks untouched for two weeks but says how many', () => {
  const s = state(); s.tasks = {};
  const old = new Date(Date.now() - 20 * 864e5).toISOString(), now = new Date().toISOString();
  s.tasks.T1 = { id: 'T1', n: 1, repo: 'retro-game-platform', status: 'planned', channel: 'c', request: 'old plan', created: old };
  s.tasks.T2 = { id: 'T2', n: 2, repo: 'retro-game-platform', status: 'planned', channel: 'c', request: 'new plan', created: now };
  const out = attention('c', 1);
  assert.match(out, /T2/);
  assert.doesNotMatch(out, /T1 \(/);
  assert.match(out, /1 older task/);
  s.tasks = { T1: s.tasks.T1 };
  assert.match(attention('c', 1), /No tasks.*\n1 older task/);
});

test('the daily digest reports merged, finished, stopped and waiting work', () => {
  const s = state(); s.tasks = {};
  const now = new Date().toISOString(), old = new Date(Date.now() - 3 * 864e5).toISOString();
  s.tasks.T5 = { id: 'T5', n: 5, repo: 'server-hub', status: 'done', created: old, finished: now, merged: now };
  s.tasks.T6 = { id: 'T6', n: 6, repo: 'ai-daytrading-bot', status: 'done', created: now, finished: now, pushed: true };
  s.tasks.T7 = { id: 'T7', n: 7, repo: 'the-crease', status: 'failed', created: now, finished: now };
  s.tasks.T8 = { id: 'T8', n: 8, repo: 'retro-game-platform', status: 'planned', created: now };
  s.tasks.T9 = { id: 'T9', n: 9, repo: 'retro-game-platform', status: 'done', created: old, finished: old };
  const d = tasks.dailyDigest();
  assert.match(d, /Merged: T5/);
  assert.match(d, /Finished: T6 \(trading\) \(pushed\)/);
  assert.match(d, /Stopped: T7/);
  assert.match(d, /Waiting on you: 3 \(T9 to review, T8 plan, T6 to merge\)/);
  s.tasks.T9.dismissed = true;
  assert.match(tasks.dailyDigest(), /Waiting on you: 2 \(T8 plan, T6 to merge\)/);
  delete s.tasks.T9.dismissed;
  assert.doesNotMatch(d.split('Waiting on you')[0], /T9/); // finished 3 days ago: not in "since yesterday"
  assert.match(d, /T9 to review/);                           // but still waiting on the owner
  s.tasks = {};
  assert.match(tasks.dailyDigest(), /No agent work/);
});

test('missing promised checks prevent a merge suggestion in the digest, priorities and attention',()=>{
  const s=state(),now=new Date().toISOString();
  const t={id:'T61',n:61,kind:'plan',repo:'retro-game-platform',channel:'hq',status:'done',
    created:now,finished:now,pushed:now,workflow:{checks:['unit','browser']},checkResults:[{key:'unit',status:'passed'}]};
  s.tasks={T61:t};
  try{
    assert.match(attention('hq',1),/missing check results/);
    assert.match(tasks.dailyDigest(),/T61 needs attention/);
    assert.doesNotMatch(tasks.dailyDigest(),/to merge|Finished: T61/);
    assert.match(require('../repair-evidence').warning(t,'abc'),/no recorded result/);
    assert.match(require('../project-flow').context({id:'T62',repo:t.repo,profile:'owner',channel:'hq'},[t]),/WebKit missing result/);
    assert.equal(require('../next-step').shortlist([t])[0].priority,0);
    t.checkResults.push({key:'browser',status:'passed'});
    assert.match(tasks.dailyDigest(),/T61 to merge/);
  }finally{s.tasks={};}
});

test('logs keep only recent days', () => {
  const f = path.join(home, 'log.jsonl');
  const old = new Date(Date.now() - 90 * 864e5).toISOString(), now = new Date().toISOString();
  fs.writeFileSync(f, [JSON.stringify({ at: old, a: 1 }), JSON.stringify({ at: now, a: 2 }), 'not json'].join('\n') + '\n');
  assert.equal(tasks.trimLog(f, 60), 2);
  assert.deepEqual(fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l).a), [2]);
  assert.equal(tasks.trimLog(f, 60), 0);
  assert.equal(tasks.trimLog(path.join(home, 'missing.jsonl')), 0);
});

test('digest reads the actual usage log token fields and legacy fields', () => {
  const at = new Date().toISOString();
  fs.mkdirSync(path.dirname(tasks.USAGE_FILE), { recursive: true });
  fs.writeFileSync(tasks.USAGE_FILE, [{ at, agent: 'codex', tokens: { in: 6000, out: 2000 } },
    { at, agent: 'claude', tokens: { input: 1400, output: 600 } }].map(r => JSON.stringify(r)).join('\n'));
  try { assert.match(tasks.dailyDigest(), /10k tokens/); }
  finally { fs.unlinkSync(tasks.USAGE_FILE); }
});

test('a merged PR into a different base or an older task revision keeps current work pending', async t => {
  const s = state(); s.tasks = {};
  for (const n of [90, 91, 92]) s.tasks['T' + n] = { id: 'T' + n, repo: 'server-hub', pushed: '2026-11-29T12:00:00Z' };
  t.mock.method(global, 'fetch', async url => {
    const id = decodeURIComponent(url).match(/jarvis\/(T\d+)/)[1];
    const json = data => ({ ok: true, json: async () => data });
    if (url.includes('/compare/')) return id === 'T92' ? { ok: false, status: 404, json: async () => ({}) }
      : json({ ahead_by: 2, commits: [{ sha: 'current' }] });
    return json([{ number: 5, merged_at: '2026-11-28T15:00:00Z', base: { ref: id === 'T90' ? 'staging' : 'main' },
      head: { ref: 'jarvis/' + id, sha: id === 'T90' ? 'current' : 'older', repo: { full_name: 'epondboys-dot/server-hub' } } }]);
  });
  assert.equal(await tasks.reconcileMerged({ JARVIS_PUSH_TOKEN: 'test' }, true), 0);
  assert.ok(Object.values(s.tasks).every(row => !row.merged));
});

test('health levels and alerts: posted once, again on worsening, and on recovery', () => {
  const { tempLevel, diskLevel, T } = health._test, t = T({});
  assert.equal(tempLevel(50, 83, 90), 'ok'); assert.equal(tempLevel(85, 83, 90), 'warn'); assert.equal(tempLevel(95, 83, 90), 'bad'); assert.equal(tempLevel(null, 83, 90), 'info');
  assert.equal(diskLevel(50, t), 'ok'); assert.equal(diskLevel(8, t), 'warn'); assert.equal(diskLevel(3, t), 'bad');
  const res = level => ({ machines: [{ name: 'PA PC', online: true, readings: [{ key: 'pa.gpuTemp', label: 'GPU temp', value: 'x', level }] }] });
  assert.equal(health.alerts(res('warn')).length, 1);
  assert.equal(health.alerts(res('warn')).length, 0);            // same problem: not repeated
  assert.equal(health.alerts(res('bad')).length, 1);             // got worse: posted again
  assert.match(health.alerts(res('ok'))[0], /Back to normal: PA PC gpu temp/);
  assert.equal(health.alerts(res('ok')).length, 0);
});

test('dismiss hides tasks without deleting them, restore brings them back, running tasks are skipped', async () => {
  const s = state(); s.tasks = {};
  const now = new Date().toISOString(), old = new Date(Date.now() - 9 * 864e5).toISOString();
  s.tasks.T1 = { id: 'T1', n: 1, repo: 'retro-game-platform', status: 'done', channel: 'c', request: 'a', created: old, finished: old };
  s.tasks.T2 = { id: 'T2', n: 2, repo: 'retro-game-platform', status: 'planned', channel: 'c', request: 'b', created: now };
  s.tasks.T3 = { id: 'T3', n: 3, repo: 'retro-game-platform', status: 'working', channel: 'c', request: 'c', created: old };
  const replies = []; const run = t => tasks.handle(t, 'owner', {}, async m => replies.push(m), { channel: 'c' });
  assert.ok(tasks.isTaskCommand('dismiss T1 T3'));
  await run('dismiss T1, T3');
  assert.match(replies.at(-1), /Dismissed T1 \(skipped T3/);
  assert.doesNotMatch(attention('c', 1), /T1 \(/);
  assert.ok(s.tasks.T1, 'not deleted');
  await run('restore T1');
  assert.match(attention('c', 1), /T1 \(/);
  await run('dismiss old');
  assert.match(replies.at(-1), /Dismissed T1\./);  // T2 is new, T3 is running
});

test('tasks merged on GitHub by hand are noticed: merged PR, or nothing left that is not on main', async t => {
  const s = state(); s.tasks = {};
  const now = new Date().toISOString();
  for (const n of [28, 29, 30]) s.tasks[`T${n}`] = { id: `T${n}`, n, repo: 'ai-daytrading-bot', status: 'done', pushed: true, channel: 'c', request: 'r', created: now, finished: now };
  t.mock.method(global, 'fetch', async url => {
    const u = String(url);
    const json = body => ({ ok: true, json: async () => body });
    if (/pulls\?state=closed/.test(u)) return json(/T28/.test(decodeURIComponent(u)) ? [{ number: 2, merged_at: '2026-11-28T15:00:00Z',
      base: { ref: 'main' }, head: { sha:'a'.repeat(40),ref: 'jarvis/T28', repo: { full_name: 'epondboys-dot/ai-daytrading-bot' } } }] : []);
    if (/compare\/main\.\.\..*T29/.test(decodeURIComponent(u))) return json({ ahead_by: 0, behind_by: 4, merge_base_commit:{sha:'b'.repeat(40)} });
    return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({ message: 'Not Found' }) };
  });
  assert.equal(await tasks.reconcileMerged({ JARVIS_PUSH_TOKEN: 'test' }, true), 2);
  assert.equal(s.tasks.T28.pr, 2);
  assert.equal(s.tasks.T28.mergedHead,'a'.repeat(40));
  assert.equal(s.tasks.T29.mergedHead,'b'.repeat(40));
  assert.ok(s.tasks.T29.merged);
  assert.equal(s.tasks.T30.merged, undefined); // branch gone and no merged PR: left alone
  assert.doesNotMatch(attention('c', 1), /T28|T29/);
});

test('morning reconciliation distinguishes an unavailable API from no observed merges',async t=>{
  const s=state(),cfg={JARVIS_PUSH_TOKEN:'fixture'};
  s.tasks={T1:{id:'T1',repo:'server-hub',pushed:true}};
  t.mock.method(global,'fetch',async()=>({ok:false,status:403,json:async()=>({message:'PRIVATE'})}));
  assert.equal(await tasks.reconcileMerged(cfg,true),0);
  await assert.rejects(tasks.reconcileMerged(cfg,true,{reportGaps:true}),/^Error: Merge reconciliation incomplete$/);
  assert.equal(s.tasks.T1.merged,undefined);
  s.tasks={};
});

test('"dismiss old" says why nothing qualifies, and takes a day count', async () => {
  const s = state(); s.tasks = {};
  const d = n => new Date(Date.now() - n * 864e5).toISOString();
  s.tasks.T3 = { id: 'T3', n: 3, repo: 'retro-game-platform', status: 'done', channel: 'c', request: 'a', created: d(6), finished: d(6) };
  s.tasks.T8 = { id: 'T8', n: 8, repo: 'retro-game-platform', status: 'planned', channel: 'c', request: 'b', created: d(1) };
  const replies = []; const run = t => tasks.handle(t, 'owner', {}, async m => replies.push(m), { channel: 'c' });
  await run('dismiss old');
  assert.match(replies.at(-1), /Nothing here is untouched for 7\+ days yet .*T3, is 6 day/);
  assert.match(replies.at(-1), /dismiss T3 T8/);
  await run('dismiss old 3');
  assert.match(replies.at(-1), /^Dismissed T3\./);
  assert.ok(!s.tasks.T8.dismissed);
});

test('Jarvis\'s own time limit is reported as running out of time, not as a machine being offline', () => {
  assert.match(plainError(new Error('claude exited 143\n(timed out)')), /ran out of time/);
  assert.match(plainError(new Error('ssh: connect to host 10.10.10.87 port 22: Operation timed out'), 'the PA PC'), /couldn't reach the PA PC/);
});

test('reconciliation follows the exact push across deleted or reused branches and ignores stale requests',async t=>{
  const s=state(),cfg={JARVIS_PUSH_TOKEN:'fixture'},sha='a'.repeat(40),other='b'.repeat(40);
  const task={id:'T81',repo:'server-hub',pushed:'2026-12-18T12:00:00Z',pushedHead:sha};
  s.tasks={T81:task};
  let mode='different';
  const requested=[];
  t.mock.method(global,'fetch',async url=>{
    requested.push(url);
    const json=data=>({ok:true,json:async()=>data});
    if(url.includes('/compare/')){
      if(mode==='during')task.pushedHead=other;
      if(mode==='different'||mode==='same')return {ok:false,status:404,json:async()=>({})};
      return json({ahead_by:0,merge_base_commit:{sha:mode==='wrong-base'?other:sha}});
    }
    return json([{number:81,merged_at:'2026-12-18T15:00:00Z',base:{ref:'main'},
      head:{ref:'jarvis/T81',sha:mode==='same'?sha:other,repo:{full_name:'epondboys-dot/server-hub'}}}]);
  });
  for(mode of ['different','wrong-base','during']){
    assert.equal(await tasks.reconcileMerged(cfg,true),0);
    assert.equal(task.merged,undefined);
  }
  task.pushedHead=sha;
  mode='same';
  assert.equal(await tasks.reconcileMerged(cfg,true),1);
  assert.equal(task.mergedHead,sha);
  assert.equal(task.pr,81);
  assert.ok(requested.filter(u=>u.includes('/compare/')).every(u=>u.endsWith('main...'+sha)));
  s.tasks={};
});

test('background merge check is scoped to one task and revalidates authority before saving',async t=>{
  const s=state(),cfg={JARVIS_PUSH_TOKEN:'fixture'},sha='b'.repeat(40);
  const task={id:'T88',repo:'server-hub',pushed:true,pushedHead:sha};
  s.tasks={T87:{...task,id:'T87'},T88:task};
  const mock=t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({ahead_by:0,merge_base_commit:{sha}})}));
  for(const allowed of [false,true]){
    await tasks.reconcileMerged(cfg,true,{only:task,stillEligible:()=>allowed});
    assert.equal(!!task.merged,allowed);
    assert.equal(s.tasks.T87.merged,undefined);
  }
  assert.equal(mock.mock.callCount(),2);
  assert.equal(task.mergedHead,sha);
  s.tasks={};
});

test('a changed remote branch cannot get a task merge confirmation',async t=>{
  const s=state(),cfg={JARVIS_PUSH_TOKEN:'fixture'},requests=[],answers=[];
  s.tasks={T83:{id:'T83',repo:'server-hub',status:'done',channel:'hq',pushed:true,pushedHead:'a'.repeat(40)}};
  t.mock.method(global,'fetch',async(url,options)=>{
    requests.push(options.method);
    return {ok:true,json:async()=>({ref:'refs/heads/jarvis/T83',object:{sha:'b'.repeat(40),type:'commit'}})};
  });
  for(const text of ['merge T83','confirm merge T83'])
    await tasks.handle(text,'owner',cfg,m=>answers.push(m),{ownerProfile:true,channel:'hq'});
  assert.match(answers[0],/differs from the last push/);
  assert.match(answers[1],/first so you can see/);
  assert.deepEqual(requests,['GET']);
  s.tasks={};
});
