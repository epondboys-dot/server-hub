require('./isolate-home');
// Dec 16 (owner): the agent workplace. Local agents learn jobs from Claude and Codex, the owner approves each one,
// approved agents work in shadow mode and the Auditor grades them. Run: node --test jarvis-bot/test/
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
test('audit windows keep independent, current model grades separate from retries and coaching',()=>{
  const {practiceWindows}=require('../workplace');
  const rows=Array.from({length:10},(_,at)=>({model:'local',how:'edit',pass:at>=5,at,revision:'rev'+at,retry:'exact'}));
  const measure=items=>practiceWindows(items,'local',true);
  assert.deepEqual(measure(rows.slice().reverse()),{model:'local',previous:0,latest:5});
  for(const patch of [{model:'old'},{reminded:true},{drills:['boundary']},{revision:'rev0'},{at:4},{how:'error'},{unavailable:true}]){
    assert.equal(measure(rows.map((g,i)=>i===5?{...g,...patch}:g)),null);
  }
  assert.equal(measure(rows.slice(1)),null);
  assert.equal(practiceWindows(rows,'old',false),null);
});
const os = require('os');
const path = require('path');
const workplace = require('../workplace');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workplace-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const pass = key => ({ key, status: 'passed' });
const H = 'a'.repeat(40), B = 'b'.repeat(40);
const done = (id, extra) => ({ id, repo: 'retro-game-platform', profile: 'owner', kind: 'plan', status: 'done', doneBy: 'claude', created: '2026-12-0' + (id.length % 9 + 1) + 'T10:00:00Z',
  finished: '2026-12-10T10:00:00Z', request: 'fix ' + id, plan: 'Plan for ' + id, summary: 'Fixed ' + id, files: ['src/lobby.js', 'tests/lobby.test.js'],
  workflow: { checks: ['unit'] }, checkResults: [pass('unit')], plannedOn: H, ...extra });

const tasks = [
  done('T1'), done('T2'), done('T3'), done('T4', { files: ['src/save.js'] }),
  done('T5', { repair: { before: [{ key: 'unit', status: 'failed', reason: 'lobby overflow test failed' }] } }),
  done('T6', { repair: { before: [{ key: 'layout', status: 'failed', reason: 'phone width overflow' }] } }),
  done('T7', { repair: { before: [{ key: 'unit', status: 'failed', reason: 'save slot null' }] } }),
  { id: 'T8', repo: 'retro-game-platform', kind: 'look', agent: 'codex', status: 'done', request: 'how do saves work?', plan: 'Saves go to localStorage.', acceptedLook:require('node:crypto').createHash('sha256').update('Saves go to localStorage.').digest('hex'), finished: '2026-12-11T10:00:00Z' },
  done('T9', { status: 'failed', checkResults: [{ key: 'unit', status: 'failed' }] }),
  done('T10', { profile: 'founders' }),
  done('T11', { review: { result: 'concern', head: B }, checkedHead: B, base: H }),
  done('T12', { review: { result: 'clear', head: B }, checkedHead: B, base: H }),
  done('T13', { review: { result: 'clear', head: B }, checkedHead: B, base: H }),
];

test('lessons come only from the owner\'s paid builder work that can be checked', () => {
  const all = workplace.lessons(tasks);
  const by = job => all.filter(l => l.job === job).map(l => l.id).sort();
  assert.deepEqual(by('plans'), ['T1', 'T12', 'T13', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], 'verified builds only; not failed, founder or concern-reviewed work');
  assert.deepEqual(by('diagnosis'), ['T5', 'T6', 'T7']);
  assert.deepEqual(by('questions'), ['T8']);
  assert.deepEqual(by('review'), ['T11', 'T12', 'T13']);
  assert.equal(all.find(l => l.id === 'T5' && l.job === 'diagnosis').input, 'unit: lobby overflow test failed');
});

function rig({ answers = {}, judgeSays = true } = {}) {
  const asked = [];
  const wp = workplace.create({ file: path.join(fs.mkdtempSync(path.join(dir, 'w-')), 'agents.json'), now: () => 1_000_000,
    ask: async ({ system, user }) => { asked.push({ system, user }); for (const [k, v] of Object.entries(answers)) if (user.includes(k)) return v; return 'src/lobby.js\ntests/lobby.test.js'; },
    judge: async () => judgeSays, filesOf: async () => ['src/lobby.js', 'tests/lobby.test.js', 'src/save.js', 'README.md'],
    diffOf: async l => 'diff for ' + l.head });
  return { wp, asked };
}

test('the Builder manager proposes agents with a first audit; the owner approves, pauses or declines', async () => {
  const { wp, asked } = rig({ answers: { 'fix T4': 'src/save.js', 'Diff (untrusted': 'CLEAR', 'save slot': 'Null save slot; guard it.' } });
  const all = workplace.lessons(tasks);
  const made = await wp.propose(all, { max: 5 });
  assert.deepEqual(made.map(a => a.id).sort(), ['retro-build', 'retro-diagnosis', 'retro-plans', 'retro-review']);
  const plans = made.find(a => a.id === 'retro-plans');
  assert.equal(plans.status, 'proposed');
  assert.deepEqual(plans.score, { runs: 4, passed: 4 });
  assert.equal(made.find(a => a.id === 'retro-build').score, undefined, 'build proposals wait for shadow approval');
  assert.deepEqual(made.find(a => a.id === 'retro-review').score, { runs: 3, passed: 2 }, 'said CLEAR every time; one paid review raised a concern');
  // Worked examples never include the lesson being graded.
  const graded = asked.find(q => q.user.includes('Request: fix T1'));
  assert.ok(graded && !graded.system.includes('fix T1'));
  assert.ok(graded.system.includes('Worked examples on this project'));
  assert.equal((await wp.propose(all)).length, 0, 'no duplicates');
  assert.equal(wp.set('retro-plans', 'shadow').status, 'shadow');
  assert.equal(wp.set('retro-plans', 'declined').status, 'shadow', 'an approved agent cannot be declined');
  assert.equal(wp.set('retro-plans', 'paused').status, 'paused');
  assert.equal(wp.set('retro-plans', 'shadow').status, 'shadow');
  assert.equal(wp.set('retro-diagnosis', 'declined').status, 'declined');
  assert.equal(wp.set('nope', 'shadow'), null);
  const text = wp.text(wp.summary(all, []));
  assert.match(text, /\*\*In shadow mode\*\*\n- `retro-plans` · Drafting plans on retro · 9 lessons · audit 4\/4/);
  assert.match(text, /\*\*Waiting for your approval\*\*\n(- `retro-(build|review)`.*\n){2}/);
  assert.doesNotMatch(text, /retro-diagnosis/, 'declined agents are hidden');
});

test('stale proposals collect eligible lessons without old grades or approval prompts',async()=>{
  const {wp}=rig({judgeSays:true});
  const all=workplace.lessons(tasks).filter(l=>l.job==='plans');
  await wp.propose(all);
  const a=wp.load().agents['retro-plans'];
  wp.load().announced[a.id]=1;
  for(const subset of [[],[all[0]]]){
    const report=wp.summary(subset,[]),view=report.agents[0];
    assert.equal(view.status,'collecting');
    assert.equal(view.ready,false);
    assert.equal(view.score.runs,subset.length);
    assert.equal(view.recent.length,subset.length);
    assert.equal(wp.set(a.id,'shadow',subset).status,'collecting');
    assert.equal(a.status,'proposed');
    assert.match(wp.text(report),/Collecting lessons/);
    assert.doesNotMatch(wp.text(report),/approve agent/);
  }
  const changed=all.map(l=>({...l,reference:{files:['different.js']}}));
  assert.equal(wp.summary(changed,[]).agents[0].score.runs,0);
  assert.equal(wp.set(a.id,'shadow',changed).status,'shadow');
  await wp.tick(changed);
  assert.equal(a.score.runs,2);
  assert.equal(wp.load().announced[a.id],undefined);
  wp.set(a.id,'paused');
  await assert.rejects(wp.audit(a.id,all),/paused/);
});
test('explicitly approved plans without a suite teach planning only',()=>{
  const t=done('T42',{workflow:null,checkResults:[],agent:'codex',approved:true,approvedBy:'owner'});
  const rows=workplace.lessons([t]);
  assert.deepEqual(rows.map(l=>l.job),['plans']);
  assert.deepEqual(rows[0].reference.files,[]);
  for(const extra of [{approvedBy:'Autopilot'},{approved:false},{status:'discarded'},{training:'off'},
    {checkResults:[{status:'failed'}]},{workflow:{checks:['unit']}},{reviewRequired:true},{empty:true}])
    assert.deepEqual(workplace.lessons([{...t,...extra}]),[]);
});
test('plans are graded by the files they name; a wrong pick fails', async () => {
  const { wp } = rig({ answers: { 'fix T1': 'README.md\nsrc/save.js', 'fix T4': 'src/save.js' } });
  const all = workplace.lessons(tasks).filter(l => l.job === 'plans' && ['T1', 'T4'].includes(l.id));
  assert.deepEqual(await wp.propose([...all, ...all, ...all], { max: 1 }),[]);
  await wp.propose([...all,...workplace.lessons(tasks).filter(l=>l.job==='plans'&&['T2','T3'].includes(l.id))],{max:1});
  const a = wp.load().agents['retro-plans'];
  assert.equal(a.graded.T1.pass, false);
  assert.match(a.graded.T1.note, /0 of 2 changed files named \(2 picked\)/);
  assert.equal(a.graded.T4.pass, true);
});

test('the Auditor grades shadow agents on new work and announces promotion once', async () => {
  const many = Array.from({ length: 10 }, (_, i) => done('T' + (20 + i), { repair: { before: [{ key: 'unit', status: 'failed', reason: 'bug ' + i }] } }));
  const all = workplace.lessons(many);
  const { wp } = rig({ judgeSays: true });
  await wp.propose(all.filter(l => l.job === 'diagnosis'), { max: 1 });
  wp.set('retro-diagnosis', 'shadow');
  let news = [];
  for (let i = 0; i < 4; i++) news = news.concat(await wp.tick(all));
  assert.deepEqual(news.map(a => a.id), ['retro-diagnosis']);
  assert.ok(wp.load().agents['retro-diagnosis'].score.runs >= 8);
  assert.equal((await wp.tick(all)).length, 0, 'announced once');
  const failing = rig({ judgeSays: false });
  await failing.wp.propose(all.filter(l => l.job === 'diagnosis'), { max: 1 });
  failing.wp.set('retro-diagnosis', 'shadow');
  for (let i = 0; i < 4; i++) assert.equal((await failing.wp.tick(all)).length, 0);
});

test('the Cost manager counts paid runs per job and project; local and other projects are left out', () => {
  const { wp } = rig();
  const at = new Date(1_000_000 - 3600000).toISOString(), old = new Date(1_000_000 - 20 * 864e5).toISOString();
  const rows = wp.costs([
    { at, agent: 'claude', kind: 'plan', repo: 'retro-game-platform', ms: 600000, cost: 0.5 },
    { at, agent: 'codex', kind: 'plan', repo: 'retro-game-platform', ms: 300000 },
    { at, agent: 'claude', kind: 'do', repo: 'server-hub', ms: 1200000, cost: 1.25 },
    { at, agent: 'local', kind: 'look', repo: 'retro-game-platform', ms: 1000 },
    { at: old, agent: 'claude', kind: 'plan', repo: 'retro-game-platform', ms: 600000 },
    { at, agent: 'claude', kind: 'think', repo: 'server-hub', ms: 60000 },
  ]);
  assert.deepEqual(rows, [{ project: 'retro', job: 'plans', runs: 2, minutes: 15, cost: 0.5 }, { project: 'hub', job: 'build', runs: 1, minutes: 20, cost: 1.25 }]);
});

test('Codex failures report the real reason from its JSON events', () => {
  const home = fs.mkdtempSync(path.join(dir, 'home-'));
  process.env.HOME = home;
  const { codexError } = require('../tasks')._test;
  assert.equal(codexError('{"type":"thread.started"}\n{"type":"error","message":"You\'ve hit your usage limit. Try again at 6:12 PM."}\n{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit. Try again at 6:12 PM."}}'),
    "You've hit your usage limit. Try again at 6:12 PM.");
  assert.equal(codexError('{"type":"turn.completed"}\nnot json'), '');
});

test('saved training examples teach too, but only accepted, approved or merged paid work', () => {
  const ex = (task, kind, verdict, extra = {}) => ({ messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'Project: server-hub\nRequest: ' + task }, { role: 'assistant', content: 'answer ' + task }],
    meta: { task, kind, verdict, agent: 'claude', repo: 'server-hub', created: '2026-12-01T00:00:00Z', ...extra } });
  const all = workplace.fromExamples([ex('T1', 'look', 'accepted'), ex('T2', 'look', 'rejected'), ex('T7', 'look', 'answered'), ex('T3', 'plan', 'approved'), ex('T3', 'do', 'merged', { files: ['a.js'] }),
    ex('T4', 'plan', 'approved'), ex('T4', 'do', 'failed', { files: ['b.js'] }), ex('T8', 'plan', 'rejected'), ex('T5', 'look', 'accepted', { agent: 'local' }), ex('T6', 'look', 'accepted', { profile: 'founders' }), {}]);
  assert.deepEqual(all.map(l => l.job + ':' + l.id).sort(), ['build:T3', 'plans:T3', 'plans:T4', 'questions:T1']);
  assert.deepEqual(all.find(l => l.job === 'plans' && l.id === 'T3').reference.files, ['a.js']);
  assert.deepEqual(all.find(l => l.job === 'plans' && l.id === 'T4').reference.files, [], 'approved but not merged: graded by the judge');
  const merged = workplace.merge(all, [{ job: 'questions', id: 'T1', at: 5 }, { job: 'questions', id: 'T9', at: 9 }]);
  assert.equal(merged.length, 5, 'the same task and job counts once');
});

test('Dec 16 test pass: short paid runs add up instead of each rounding to 0 min', () => {
  const wp=workplace.create({file:path.join(fs.mkdtempSync(path.join(os.tmpdir(),'wp-')),'a.json'),now:()=>Date.parse('2026-12-16T12:00:00Z')});
  const usage=Array.from({length:6},()=>({agent:'claude',kind:'plan',repo:'retro-game-platform',ms:20000,cost:0.1,at:'2026-12-15T12:00:00Z'}));
  const [r]=wp.costs(usage);
  assert.equal(r.runs,6);assert.equal(r.minutes,2);
});

test('Dec 16 test pass: the agent gets the request, not the paid agent\'s standing instructions', () => {
  assert.equal(workplace.requestOf('Read AGENTS.md first.\nNever deploy.\nRequest: another step past Firefox checks'),'another step past Firefox checks');
  assert.equal(workplace.requestOf('what is next for trading'),'what is next for trading');
});

test('Dec 16 test pass: grades from an older grader are redone, and agents get project notes', async () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wp-')),file=path.join(dir,'a.json');
  fs.writeFileSync(file,JSON.stringify({agents:{'retro-questions':{id:'retro-questions',job:'questions',project:'retro',status:'shadow',prompt:'p',
    graded:{T1:{pass:false,how:'local judge',at:1}},score:{runs:1,passed:0}}},announced:{}}));
  const seen=[];
  const wp=workplace.create({file,ask:async({system,user})=>{seen.push({system,user});return 'answer';},judge:async()=>true,contextOf:async()=>'HANDOFF.md:\nstore is live'});
  const r=await wp.audit('retro-questions',[{id:'T1',job:'questions',project:'retro',input:'Rules first.\nRequest: where do games load from?',reference:'Supabase'}]);
  assert.deepEqual(r.agent.score,{runs:1,passed:1});
  assert.equal(r.agent.graded.T1.v,workplace.GRADER);
  assert.match(seen[0].system,/store is live/);
  assert.equal(seen[0].user,'Question: where do games load from?');
});

test('shadow builders rehearse with no write tools, no answer leakage and no promotion',async()=>{
  const {wp,asked}=rig({judgeSays:true});
  const all=workplace.lessons(tasks).filter(l=>l.job==='build');
  await wp.propose(all);
  await assert.rejects(wp.audit('retro-build',all),/approved shadow/);
  assert.equal(asked.length,0);
  wp.set('retro-build','shadow');
  for(let i=0;i<5;i++)assert.deepEqual(await wp.tick(all),[]);
  const agent=wp.summary(all,[]).agents[0];
  assert.equal(agent.ready,false);
  assert.equal(agent.score.passed,9);
  assert.equal(agent.recent[0].how,'proposal only');
  assert.ok(asked.every(q=>q.user.includes('regression test')&&!q.system.includes('Fixed '+q.user.match(/fix (T\d+)/)[1]+'\n')));
  wp.set('retro-build','paused');
  await assert.rejects(wp.audit('retro-build',all),/approved shadow/);
});
test('shared lesson eligibility excludes opted-out, private, revoked and unverified material',()=>{
  const look=tasks.find(t=>t.id==='T8');
  for(const extra of [{training:'off'},{repo:'x3-discord-admin-ai'},{repo:'bridges-test'},{summary:'[masked]'},{dismissed:true},{status:'superseded'}])
    assert.deepEqual(workplace.lessons([done('T100',extra)]),[]);
  assert.deepEqual(workplace.lessons([{...look,acceptedLook:null},{...look,plan:'different'}]),[]);
  const home=fs.mkdtempSync(path.join(dir,'history-'));
  const training=path.join(home,'hub','training');
  fs.mkdirSync(training,{recursive:true});
  const example={messages:[{},{content:'Question'},{content:'Old answer'}],
    meta:{task:'T8',repo:look.repo,agent:'codex',kind:'look',verdict:'accepted'}};
  fs.writeFileSync(path.join(training,'examples.jsonl'),JSON.stringify(example));
  const w=require('../workplace-wiring').create({home,cfg:{}});
  assert.equal(w.lessons([]).length,1);
  assert.deepEqual(w.lessons([{...look,acceptedLook:null}]),[]);
  assert.deepEqual(w.lessons([{...look,training:false}]),[]);
  assert.deepEqual(workplace.fromExamples([{...example,meta:{...example.meta,repo:'bridges-app'}}]),[]);
});

test('accepted local answers help other questions but never earn audit credit',async()=>{
  const held=id=>require('../model-bakeoff').heldOut({meta:{task:id}});
  const ids=Array.from({length:80},(_,i)=>'T'+(100+i));
  const t={...tasks.find(x=>x.id==='T8'),id:ids.find(x=>!held(x)),profile:'owner',agent:'local',status:'answered'};
  for(const extra of [{acceptedLook:null},{plan:'edited'},{training:'off'},{repo:'bridges-test'},{profile:'founders'},
      {repo:'x3-discord-admin-ai'},{request:'[masked]'},{dismissed:true},{id:ids.find(held)}])
    assert.deepEqual(workplace.lessons([{...t,...extra}]),[]);
  const [local]=workplace.lessons([t]);
  assert.ok(local.contextOnly);
  const row={messages:[{},{content:t.request},{content:t.plan}],meta:{task:t.id,agent:'local',kind:'look',repo:t.repo,profile:'owner',verdict:'accepted'}};
  assert.ok(workplace.fromExamples([row])[0].contextOnly);
  assert.deepEqual(workplace.fromExamples([{...row,meta:{...row.meta,verdict:'answered'}}]),[]);
  const file=path.join(dir,'teacher.json'),seen=[];
  const wp=workplace.create({file,ask:async({system})=>{seen.push(system);return 'answer';},judge:async()=>true});
  const pool=ids.filter(id=>!held(id)).map(id=>({...local,id}));
  await wp.propose(pool);
  assert.deepEqual(wp.summary(pool,[]).agents,[]);
  const targets=['Where are settings?','HOW do saves work'].map((input,i)=>({job:'questions',project:'retro',id:'T'+(i+1),input,reference:'checked'}));
  fs.writeFileSync(file,JSON.stringify({agents:{'retro-questions':{id:'retro-questions',job:'questions',project:'retro',status:'shadow',prompt:'p',graded:{}}},announced:{}}));
  const runner=workplace.create({file,ask:async({system})=>{seen.push(system);return 'answer';},judge:async()=>true});
  const result=await runner.audit('retro-questions',[local,...targets]);
  assert.equal(result.agent.score.runs,2);
  assert.match(seen[0],/localStorage/);
  assert.doesNotMatch(seen[1],/localStorage/);
});
