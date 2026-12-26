'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'pilot-'));
process.env.HOME=process.env.USERPROFILE=home;
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const pilot=require('../autopilot');
const tasks=require('../tasks');
const owner={user:'1',channel:'hq',owner:true};
const ready='Fix code and verify.\nREADY FOR LOCAL CHECKS';
test('read-only priorities rank concrete blockers before plans and stay in the requested project',()=>{
  const f=fixture(),projects=tasks._test.PROJECTS;
  function row(n,name,status,extra={}){
    const id='T'+n;
    f.state.tasks[id]={id,n,repo:projects[name],channel:'hq',profile:'owner',kind:'plan',status,request:'private',...extra};
  }
  row(1,'x3','planned');
  row(2,'retro','done',{checkResults:[{key:'unit',status:'failed',reason:'disk full'}]});
  row(3,'x3','answered',{kind:'look'});
  row(4,'hub','failed',{channel:'elsewhere'});
  row(5,'bridges','failed',{profile:'bridges-founders'});
  row(6,'x3','failed',{dismissed:true});
  row(7,'trading','done',{workflow:{checks:['patch']},checkResults:[{key:'patch',status:'passed'}]});
  const before=JSON.stringify(f.state);
  const text=f.say('Jarvis, what should we work on next?');
  assert.match(text,/1\. retro · T2 · Check free disk space[\s\S]*2\. trading · T7 · Review the change[\s\S]*3\. x3 · T1/);
  assert.doesNotMatch(text,/T[3456]|private/);
  assert.match(f.say('What should I fix next on X3?'),/x3 · T1/);
  assert.doesNotMatch(f.say('What should I fix next on X3?'),/T2|T7/);
  assert.match(f.say('What is our next priority for desk?'),/trading · T7/);
  assert.match(f.say('What should we try next on unknown?'),/Which project/);
  assert.equal(f.say('what should we do next?',{...owner,owner:false}),null);
  assert.equal(JSON.stringify(f.state),before);
});
test('renewing keeps the same milestones, suggestions, chain and rolling limits',async()=>{
  const f=fixture();
  f.enable('x3 then hub');
  const a=f.state.autopilot,j=a.jobs.x3,key=j.key;
  for(let i=0;i<3;i++){
    await f.tick();
    const t=f.state.tasks[j.task];
    t.merged=true;t.summary='booking fix '+i;
    f.advance();
    if(i===0) a.jobs.hub.paused='paused by owner';
  }
  j.next=['test time zones'];
  a.calls=[1000];
  assert.match(f.say('Show me the X3 roadmap'),/3 merged[\s\S]*booking fix 2[\s\S]*test time zones/);
  assert.match(f.p.decisions('hq'),/renew autopilot for x3/);
  assert.match(f.say('Keep X3 going for another week'),/confirm autopilot/);
  assert.equal(j.count,3);
  assert.match(f.say('confirm autopilot'),/Renewed/);
  assert.equal(j.key,key);
  assert.equal(a.jobs.hub.after.key,key);
  assert.equal(j.count,0);
  assert.equal(a.starts.length,3);
  assert.equal(a.calls.length,1);
  await f.tick();
  assert.equal(j.task,'T4');
  assert.match(f.say('show me the project roadmap'),/3 merged across 2/);
});
test('bulk renewals require the original owner and stop atomically on changed work',async()=>{
  const f=fixture();
  f.enable('retro and bridges');
  const {retro,bridges}=f.state.autopilot.jobs;
  assert.match(f.say('renew autopilot all'),/No eligible/);
  f.advance(8*86400000);
  for(const o of [{channel:'elsewhere'},{user:'2'}]){
    assert.match(f.say('renew autopilot all',{...owner,...o}),/No eligible/);
    assert.match(f.say('show me the project roadmap',{...owner,...o}),/No standing/);
  }
  assert.equal(f.say('renew autopilot all',{...owner,owner:false}),null);
  assert.match(f.say('renew autopilot for all'),/browser downloads webkit[\s\S]*bridges .*plan only/);
  const approved=bridges.goal;
  bridges.goal='changed';
  assert.match(f.say('confirm autopilot'),/Work changed/);
  assert.equal(retro.renewals,undefined);
  assert.doesNotMatch(f.say('renew autopilot all'),/bridges .*plan only/);
  bridges.goal=approved;
  f.say('renew autopilot all');
  f.advance(300001);
  assert.match(f.say('confirm autopilot'),/No current/);
  f.say('renew autopilot all');
  f.say('pause autopilot retro');
  assert.match(f.say('confirm autopilot'),/No current/);
  assert.match(f.say('renew autopilot all'),/Skipped retro/);
  assert.match(f.say('confirm autopilot'),/Renewed/);
  assert.equal(bridges.renewals,1);
  assert.equal(retro.renewals,undefined);
});
test('expired interrupted, unmerged and dependent goals cannot be extended',async()=>{
  const f=fixture();f.enable('x3 then hub');await f.tick();f.advance(8*86400000);
  assert.match(f.say('renew autopilot all'),/No eligible/);
  f.state.autopilot.jobs.x3.inFlight=true;
  f.state.tasks.T1.merged=true;
  assert.match(f.say('renew autopilot x3'),/No eligible/);
});
test('stalled goal lookup survives restart and keeps overdue checks visible without renewing',async()=>{
  const f=fixture();f.enable('x3');await f.tick();
  f.state.tasks.T1.checkResults=[{key:'x3',status:'failed',reason:'database busy',detail:'private'}];
  const state=structuredClone(f.state);
  const before=JSON.stringify(state);
  const p=pilot.create({state,projects:tasks._test.PROJECTS,now:()=>30*86400000,save:()=>assert.fail('read only')});
  for(const query of ['Why is X3 stuck?','Jarvis, what is blocking x3?','Why did X3 stop?', 'what needs my attention']){
    assert.match(p.command(query,owner),/expired.*T1.*SQLite writers/);
    assert.doesNotMatch(p.command(query,owner),/renew autopilot|private/);
  }
  for(const patch of [{channel:'other'},{user:'other'}])
    assert.doesNotMatch(p.command('Why is X3 stuck?',{...owner,...patch}),/T1|SQLite/);
  assert.equal(p.command('Why is X3 stuck?',{...owner,owner:false}),null);
  assert.match(p.dashboard('hq','1').goals.x3.advice,/SQLite writers/);
  assert.equal(JSON.stringify(state),before);
  state.tasks.T1.channel='other';
  assert.doesNotMatch(p.command('why is x3 stuck',owner),/SQLite|T1/);
  assert.equal(p.dashboard('hq','1').goals.x3.id,null);
});
test('a goal explains a start delay, disabled budget or pause without taking action',async()=>{
  const f=fixture();f.enable('hub and x3');
  await f.tick();
  assert.match(f.say('Why is Hub stuck?'),/start slot/);
  f.p.configureBudget(0);
  assert.match(f.say('what is holding up hub'),/disabled/);
  f.say('pause autopilot hub');
  assert.match(f.say('why is hub paused'),/No automatic restart/);
  assert.equal(f.actions.length,2);
});

test('security hold blocks missing consent and scope changes before agent work',async()=>{
  for(const change of [j=>delete j.consent,j=>j.goal+=' deploy',j=>j.drafts=true,j=>j.until++,j=>j.independentReview=false,j=>j.engines.push('firefox')]){
    const f=fixture();f.enable('hub');
    change(f.state.autopilot.jobs.hub);
    assert.match(f.say('security station'),/hub - HOLD/);
    assert.equal(f.say('security station',{...owner,owner:false}),null);
    assert.doesNotMatch(f.say('security station',{...owner,user:'other'}),/hub - HOLD/);
    await f.tick();await f.tick();
    assert.deepEqual(f.actions,[]);
    assert.equal(f.reports.length,1);
    assert.match(f.reports[0],/Security hold/);
  }
  const f=fixture();f.enable('trading');
  await f.tick({handle:async(cmd,c)=>{
    assert.equal(c.editable,false);
    assert.equal(c.allowed(),true);
    c.pilot.goal='something else';
    assert.equal(c.allowed(),false);
  }});
});
function fixture(setup) {
  let time=1000,n=0;
  const state={tasks:{}},actions=[],reports=[],stops=[];
  const p=pilot.create({projects:tasks._test.PROJECTS,state,setup,save:()=>{},stop:j=>stops.push(j.name),now:()=>time});
  const say=(s,o=owner)=>p.command(s,o);
  const enable=target=>{say('start autopilot for '+target);say('confirm autopilot');};
  const tick=(overrides={})=>p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:text=>reports.push(text),
    handle:async(cmd,c)=>{
      actions.push(cmd);
      if(cmd.startsWith('approve')) {
        const task=state.tasks[c.pilot.task],head='a'.repeat(40);
        Object.assign(task,{status:'done',checkedHead:head,doneBy:'codex',reviewRequired:true,
          review:{result:'clear',agent:'claude',head,goalLine:'app.js:1'},
          checkResults:task.workflow.checks.map(key=>({key,status:'passed'}))});
        return;
      }
      const id='T'+(++n);
      const t=state.tasks[id]={id,repo:c.pilot.repo,kind:'plan',profile:'owner',training:c.training,channel:c.channel,
        status:'planned',plan:ready,request:c.pilot.goal};
      c.register(t);
      t.workflow=require('../project-flow').propose(t);
    },...overrides});
  return {p,state,actions,reports,stops,say,enable,tick,advance:(ms=900001)=>{time+=ms;}};
}

test('only an explicit Mac goal can edit Crease, and a PA plan can never cross over',async()=>{
  const f=fixture();
  f.enable('crease');
  await f.tick();
  assert.equal(f.actions.length,1);
  const g=fixture();
  assert.match(g.say('Start autopilot for Crease on the Mac: improve queue reliability'),/origin\/master/);
  g.say('confirm autopilot');
  const j=g.state.autopilot.jobs.crease;
  assert.equal(j.isolated,true);
  await g.tick({handle:async(cmd,ctx)=>{
    g.actions.push(cmd);
    if(cmd.startsWith('approve'))return;
    const t=g.state.tasks.T1={id:'T1',machine:'jarvis',repo:j.repo,channel:'hq',kind:'plan',profile:'owner',
      training:'off',request:j.goal,status:'planned',plan:ready};
    ctx.register(t);
    t.workflow=require('../project-flow').propose(t);
    assert.deepEqual(t.workflow.checks,['creaseLint','creaseTypes','creaseTests']);
    assert.equal(pilot.eligible(j,{...t,machine:'pa-pc'}),false);
  }});
  assert.equal(g.actions.at(-1),'approve T1');
  const {testEvidence}=require('../project-flow');
  assert.equal(testEvidence('creaseTests','62 passed in 1.23s').status,'passed');
  for(const text of ['0 passed in 1.2s','3 passed, 1 skipped in 1.2s','1 failed, 3 passed in 1.2s',''])
    assert.equal(testEvidence('creaseTests',text).status,'unverified');
});

test('Crease accepts a complete Mac pytest run with warnings and still blocks incomplete runs',()=>{
  const {testEvidence,counts}=require('../project-flow');
  for(const line of ['398 passed, 1 warning in 24.56s','398 passed, 2 warnings in 65.24s (0:01:05)']){
    const output='........ [100%]\r\n'+line+'\r\n';
    assert.deepEqual(testEvidence('creaseTests',output),{status:'passed',passed:398,skipped:0});
  }
  assert.deepEqual(counts('creaseTests','397 passed, 1 skipped, 2 warnings in 3.21s'),
    {total:398,skipped:1,expectedFailures:0});
  for(const line of ['397 passed, 1 skipped, 2 warnings','398 passed, 1 warning, 8 errors',
    '1 failed, 397 passed, 1 warning','0 passed, 1 warning','398 passed, 1 xfailed, 1 warning'])
    assert.equal(testEvidence('creaseTests',line+' in 24.56s').status,'unverified');
});

test('autopilot never describes a missing suite or goal review as waiting for merge',async()=>{
  const f=fixture();
  f.enable('x3');
  await f.tick();
  const task=f.state.tasks.T1;
  assert.match(f.p.summary(),/waiting for merge/);
  task.checkResults=[];
  assert.match(f.p.summary(),/checks need attention/);
  task.checkResults=task.workflow.checks.map(key=>({key,status:'passed'}));
  delete task.review;
  delete task.reviewRequired;
  assert.match(f.p.summary(),/review needs attention/);
});

test('only the original owner can release an ordered dependency on a planner claim',async()=>{
  const f=fixture();
  f.enable('hub then x3');
  await f.tick({handle:async(cmd,c)=>{
    const t=f.state.tasks.T1={id:'T1',profile:'owner',channel:'hq',repo:c.pilot.repo,kind:'plan',
      status:'planned',request:c.pilot.goal,plan:'GOAL COMPLETE\nEVIDENCE: tests/check.js passes\nVERIFY: inspect the passing run'};
    c.register(t);
  }});
  f.advance();
  assert.match(f.reports[0],/accept completion T1/);
  assert.equal(f.p.dashboard('hq','1').goals.hub.id,'T1');
  assert.equal(f.p.dashboard('hq','1').goals.x3.phase,'Verify prerequisite');
  for(const diff of [{user:'other'},{channel:'other'}])
    assert.match(f.say('accept completion T1',{...owner,...diff}),/No matching/);
  await f.tick();
  assert.equal(f.actions.length,0);
  assert.match(f.say('accept completion T1'),/Owner verified hub/);
  assert.equal(f.p.dashboard('hq','1').goals.hub.phase,'Owner verified');
  assert.match(f.p.decisions('hq'),/owner verified completion/);
  assert.match(f.p.summary(),/owner verified completion/);
  assert.equal(f.p.dashboard('hq','1').goals.x3.phase,'Ready for idle time');
  f.state.tasks.T1.dismissed=true;
  assert.match(f.p.summary(),/prerequisite completion changed/);
  delete f.state.tasks.T1.dismissed;
  f.state.tasks.T1.plannedOn='changed';
  assert.match(f.p.summary(),/prerequisite completion changed/);
  await f.tick();
  assert.equal(f.actions.length,0);
  delete f.state.tasks.T1.plannedOn;
  await f.tick();
  assert.match(f.actions[0],/^plan x3/);
});

test('only an exact, scoped published task is polled for an external merge',async()=>{
  const f=fixture();
  f.enable('hub');
  await f.tick();
  const t=f.state.tasks.T1;
  const poll=()=>f.p.pendingPushes('hq',['1']);
  assert.deepEqual(poll(),[]);
  Object.assign(t,{pushed:true,pushedHead:'a'.repeat(40),review:{result:'manual review required'}});
  assert.deepEqual(poll(),[t]);
  assert.deepEqual(f.p.pendingPushes('other',['1']),[]);
  assert.deepEqual(f.p.pendingPushes('hq',['2']),[]);
  for(const [k,v] of Object.entries({dismissed:true,cancelRequested:true,pushedHead:'bad',repo:'other',profile:'founder',autopilot:'other'})){
    const old=t[k];t[k]=v;assert.deepEqual(poll(),[]);t[k]=old;
  }
  t.merged=true;
  assert.deepEqual(poll(),[]);
  assert.match(f.p.summary(),/T1 · merged/);
  assert.doesNotMatch(f.p.summary(),/manual review required/);
  t.merged=false;
  f.say('pause autopilot');
  assert.deepEqual(poll(),[]);
});

test('an incomplete retest is never reported as a success',()=>{
  const f=fixture();
  f.enable('hub');
  f.state.autopilot.jobs.hub.task='T1';
  const task=f.state.tasks.T1={id:'T1',status:'done',repair:{finished:true},workflow:{checks:['hub']},checkResults:[]};
  assert.doesNotMatch(f.p.summary(),/retest passed/);
  task.checkResults=[{key:'patch',status:'passed'}];
  assert.doesNotMatch(f.p.summary(),/retest passed/);
  task.checkResults.push({key:'hub',status:'passed'});
  assert.match(f.p.summary(),/retest passed/);
});

test('goal reviews require evidence from an added line, not a file name or bare clearance',async()=>{
  const t={goalReview:true,files:['app.js'],doneBy:'codex',request:'Fix',plan:'Verify the export'};
  const diff=()=>'diff --git a/app.js b/app.js\n--- a/app.js\n+++ b/app.js\n@@ -1,2 +1,2 @@\n context\n-removed\n+fixed';
  const check=answer=>pilot.review(t,{available:()=>true,diff,run:async()=>answer});
  for(const a of ['CLEAR','CLEAR other.js:2 - Now exports the right value.','CLEAR app.js:1 - This is context.',
    'CLEAR app.js:2 - password=exampleexample','CLEAR app.js:2 - yes'])
    assert.equal((await check(a)).result,'manual review required');
  const r=await check('CLEAR app.js:2 - Now exports the right value.');
  assert.equal(r.goalLine,'app.js:2');
  assert.equal(r.agent,'claude');
});

test('a sentence before the only verdict line no longer turns a clear review into a concern',async()=>{
  const t={goalReview:true,files:['app.js'],doneBy:'codex',request:'Fix',plan:'Verify the export'};
  const diff=()=>'diff --git a/app.js b/app.js\n--- a/app.js\n+++ b/app.js\n@@ -1,2 +1,2 @@\n context\n-removed\n+fixed';
  const check=answer=>pilot.review(t,{available:()=>true,diff,run:async()=>answer});
  let r=await check("I've finished reading the code.\n\nCLEAR app.js:2 - Now exports the right value.");
  assert.deepEqual([r.result,r.goalLine],['clear','app.js:2']);
  r=await check('Checked it.\nBUG app.js:2 - Returns the wrong value.');
  assert.deepEqual([r.result,r.location,r.note],['concern','app.js:2','BUG app.js:2 - Returns the wrong value.']);
  // Still strict: two verdicts, a verdict that is not last, or a verdict that is not verifiable.
  for(const a of ['Hm.\nCLEAR app.js:2 - Now exports the right value.\nBUG app.js:2 - Wrong.',
    'CLEAR app.js:2 - Now exports the right value.\nBut the test misses the empty case.',
    'Done.\nNEEDS OWNER the scope grew.'])assert.notEqual((await check(a)).result,'clear',a);
  assert.equal((await check('Read it.\nCLEAR app.js:1 - This is context, not added.')).result,'manual review required');
  r=await pilot.review({...t,goalReview:false},{available:()=>true,diff,run:async()=>'Looked at everything.\nCLEAR'});
  assert.equal(r.result,'clear');
});

test('review retry is read-only, scoped, time and budget limited, and persisted once',async()=>{
  for(const mode of ['ready','changed','paused','budget','expired','pushed','resting','unavailable']){
    const f=fixture();f.enable('hub');
    await f.tick({handle:async(cmd,c)=>{
      if(cmd.startsWith('plan ')){
        const t=f.state.tasks.T1={id:'T1',repo:c.pilot.repo,profile:'owner',channel:'hq',kind:'plan',
          plan:ready,status:'planned',training:'off',request:c.pilot.goal,plannedOn:'a'.repeat(40)};
        c.register(t);t.workflow=require('../project-flow').propose(t);return;
      }
      const t=f.state.tasks.T1;
      Object.assign(t,{approvedBy:'Autopilot',status:'done',files:['a.js'],base:t.plannedOn,doneBy:'codex',
        checkedHead:'b'.repeat(40),checkedTree:'c'.repeat(40),checkResults:[{key:'hub',status:'passed'}],
        reviewRequired:true,review:{agent:'claude',head:'b'.repeat(40),result:'unavailable'}});
    }});
    assert.match(f.p.summary(),/review retry/);
    const state=structuredClone(f.state),t=state.tasks.T1;
    let time=1800000,runs=0;
    const p=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},now:()=>time});
    const tick=()=>p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:()=>{},handle:assert.fail,
      agentsReady:a=>!a || mode!=='resting',recheck:async(task,allowed)=>{
        assert.equal(allowed(),true);assert.equal(task,t);p.reserve(task.id);runs++;
        return mode==='unavailable'?t.review:{agent:'claude',head:t.checkedHead,result:'clear',goalLine:'a.js:2'};
      }});
    await tick();assert.equal(runs,0);
    time+=1001;
    if(mode==='changed')t.plan+=' edit';
    if(mode==='paused')state.autopilot.jobs.hub.paused='paused by owner';
    if(mode==='budget')p.configureBudget('0');
    if(mode==='expired')time+=8*86400000;
    if(mode==='pushed')t.pushed=true;
    await tick();await tick();
    assert.equal(runs,['ready','unavailable'].includes(mode)?1:0,mode);
    assert.equal(state.autopilot.calls?.length || 0,runs);
    assert.equal(state.autopilot.jobs.hub.count,1);
    if(mode==='ready')assert.match(p.summary(),/waiting for merge/);
    if(mode==='unavailable')assert.match(p.summary(),/review needs attention/);
  }
});

test('fallback review stages: same agent in a fresh session, then the local model, never without the flag',async()=>{
  const diff=()=>'diff --git a/app.js b/app.js\n--- a/app.js\n+++ b/app.js\n@@ -1 +1 @@\n-old\n+new';
  const t={files:['app.js'],doneBy:'codex',request:'Fix'};
  const prompts=[];
  const run=async(agent,prompt)=>{prompts.push([agent,prompt]);return 'CLEAR';};
  // Claude (the independent reviewer for Codex work) rests.
  const free=a=>a==='codex';
  let r=await pilot.review(t,{available:free,diff,run,local:async()=>'CLEAR'});
  assert.deepEqual([r.agent,r.stage,r.result,prompts.length],['claude','independent','unavailable',0]);
  r=await pilot.review(t,{available:free,diff,run,local:assert.fail,fallback:true});
  assert.deepEqual([r.agent,r.stage,r.result],['codex','same-agent','clear']);
  assert.match(prompts[0][1],/You did not write this change/);
  assert.equal(pilot.reviewLabel(r),'Codex in a fresh session');
  // Both paid agents rest: the local model reviews, clearly labelled.
  const asked=[];
  r=await pilot.review(t,{available:()=>false,diff,run:assert.fail,local:async p=>{asked.push(p);return 'BUG app.js:1 - Breaks the export.';},fallback:true});
  assert.deepEqual([r.agent,r.stage,r.result,r.location],['local','local','concern','app.js:1']);
  assert.match(asked[0],/first-pass bug finder/);
  assert.doesNotMatch(asked[0],/NEEDS OWNER/);
  assert.equal(pilot.reviewLabel(r),"Jarvis's local model, first-pass bug check");
  r=await pilot.review(t,{available:()=>false,diff,run:assert.fail,local:async()=>'**CLEAR**',fallback:true});
  assert.deepEqual([r.stage,r.result],['local','clear']);
  r=await pilot.review(t,{available:a=>a==='codex',diff,run:async()=>'**CLEAR**',fallback:true});
  assert.equal(r.result,'concern','paid agents keep the strict format');
  r=await pilot.review({...t,goalReview:true},{available:()=>false,diff,run:assert.fail,local:async()=>'CLEAR',fallback:true});
  assert.deepEqual([r.stage,r.result],['local','clear']);
  assert.match(r.note,/first-pass/);
  // A silent local model (busy, hot) is no review at all.
  r=await pilot.review(t,{available:()=>false,diff,run:assert.fail,local:async()=>'',fallback:true});
  assert.deepEqual([r.agent,r.stage,r.result],['claude','independent','unavailable']);
  // Claude's work: Codex is independent, Claude a fresh-session fallback.
  r=await pilot.review({...t,doneBy:'claude'},{available:a=>a==='claude',diff,run,fallback:true});
  assert.deepEqual([r.agent,r.stage],['claude','same-agent']);
  // Secret-looking patches still stop every stage.
  r=await pilot.review(t,{available:()=>false,diff:()=>'+password=exampleexample',run:assert.fail,local:assert.fail,fallback:true});
  assert.equal(r.result,'manual review required');
});

test('a long-resting reviewer gets a fallback pre-review once; only the independent review opens the draft',async()=>{
  for(const mode of ['long','short','concern','none']){
    const f=fixture();f.enable('hub with draft PRs: Improve test coverage');
    await f.tick({handle:async(cmd,c)=>{
      if(cmd.startsWith('plan ')){
        const t=f.state.tasks.T1={id:'T1',repo:c.pilot.repo,profile:'owner',channel:'hq',kind:'plan',
          plan:ready,status:'planned',training:'off',request:c.pilot.goal,plannedOn:'a'.repeat(40)};
        c.register(t);t.workflow=require('../project-flow').propose(t);return;
      }
      Object.assign(f.state.tasks.T1,{approvedBy:'Autopilot',status:'done',files:['a.js'],base:f.state.tasks.T1.plannedOn,doneBy:'codex',
        checkedHead:'b'.repeat(40),checkedTree:'c'.repeat(40),checkResults:[{key:'hub',status:'passed'}],
        reviewRequired:true,review:{agent:'claude',head:'b'.repeat(40),result:'unavailable'}});
    }});
    const state=structuredClone(f.state),t=state.tasks.T1,job=state.autopilot.jobs.hub;
    assert.equal(job.drafts,true);
    let time=1800000+1001;
    const calls=[],published=[],notes=[];
    let claudeBack=time+(mode==='short'?20:90)*60000;
    const p=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},now:()=>time});
    const tick=()=>p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:x=>notes.push(x),handle:assert.fail,
      agentsReady:a=>!a || a!=='claude' || time>=claudeBack,restingUntil:a=>a==='claude'?claudeBack:0,
      publish:async(j,task)=>{published.push(task.review);return 'Draft ready';},
      recheck:async(task,allowed,{fallback=false}={})=>{
        assert.equal(allowed(),true);p.reserve(task.id);calls.push(fallback);
        if(!fallback)return {agent:'claude',stage:'independent',head:t.checkedHead,result:'clear',goalLine:'a.js:2'};
        if(mode==='none')return {agent:'claude',stage:'independent',head:t.checkedHead,result:'unavailable'};
        return {agent:'codex',stage:'same-agent',head:t.checkedHead,result:mode==='concern'?'concern':'clear',note:'Looks fine'};
      }});
    await tick();await tick();
    if(mode==='short'){
      // Back within 45 minutes: no fallback, just wait for Claude.
      assert.deepEqual(calls,[]);
      time=claudeBack;await tick();
      assert.deepEqual(calls,[false]);assert.equal(published.length,1);
      continue;
    }
    assert.deepEqual(calls,[true],mode);
    assert.equal(t.review.result,'unavailable');
    assert.equal(published.length,0,'a fallback review never opens a draft');
    assert.match(notes.at(-1),mode==='none'?/no fallback reviewer was free/:/Fallback pre-review \(Codex in a fresh session\)/);
    assert.match(notes.at(-1),/Not independent\. Claude Code reviews when back/);
    assert.match(p.summary(),/review retry/);
    // No second fallback while Claude still rests.
    time+=60001;await tick();assert.deepEqual(calls,[true]);
    // Claude returns: the independent review runs and the draft opens.
    time=claudeBack;await tick();
    assert.deepEqual(calls,[true,false],mode);
    assert.equal(t.review.result,'clear');
    assert.equal(published.length,1);
    assert.equal(published[0].agent,'claude');
    await tick();assert.equal(calls.length,2);
  }
});

test('standing approval is explicit, scoped and short lived',async()=>{
  const f=fixture();
  assert.equal(f.say('keep working on x3'),null);
  assert.equal(f.say('start autopilot for all',{...owner,owner:false}),null);
  assert.match(f.say('Keep working on X3 automatically: fix scheduling'),/fix scheduling/);
  for(const o of [{user:'2'},{channel:'other'}]) assert.match(f.say('confirm autopilot',{...owner,...o}),/No current/);
  f.advance();
  assert.match(f.say('confirm autopilot'),/No current/);
  await f.tick();
  assert.equal(f.actions.length,0);
});

test('all projects rotate with X3 first, only scoped copies run, daily cap survives restarts',async()=>{
  const f=fixture(); f.enable('all');
  await f.tick({owners:[]}); await f.tick({idle:()=>false}); await f.tick({channel:'other'});
  assert.equal(f.actions.length,0);
  for(let i=0;i<5;i++){await f.tick(); f.advance();}
  assert.equal(f.reports.length,4);
  assert.match(f.actions[0],/^plan x3 /);
  assert.deepEqual(f.actions.filter(x=>x.startsWith('approve')),['approve T1','approve T2','approve T3']);
  assert.equal(f.state.tasks.T4.status,'planned');
  f.advance(86400000);
  for(let i=0;i<4;i++){await f.tick(); f.advance();}
  assert.equal(f.reports.length,8);
  assert.equal(f.actions.length,11);
  const restored=pilot.create({projects:tasks._test.PROJECTS,state:JSON.parse(JSON.stringify(f.state)),save:()=>{},now:()=>95000000});
  assert.match(restored.summary(),/x3 · waiting for merge/);
});

test('existing work, cooldown, merge gate and per-project limit',async()=>{
  const f=fixture(); f.enable('x3');
  const other=f.state.tasks.T20={id:'T20',repo:'x3-discord-admin-ai',status:'planned'};
  await f.tick(); assert.equal(f.actions.length,0);
  other.dismissed=true;
  for(let i=1;i<=3;i++){
    await f.tick(); f.advance(); await f.tick();
    assert.equal(f.reports.length,i);
    f.state.tasks['T'+i].merged=true;
  }
  await f.tick(); assert.equal(f.reports.length,3);
  assert.match(f.p.summary(),/cycle limit/);
  f.advance(8*86400000);assert.match(f.p.summary(),/expired/);
});

test('pause cancels an in-flight cycle and no second cycle starts',async()=>{
  const f=fixture(); f.enable('x3');
  await f.tick({handle:async(cmd,ctx)=>{
    await f.tick();
    f.say('stop autopilot');
    assert.equal(ctx.allowed(),false);
  }});
  f.advance();await f.tick();
  assert.deepEqual(f.stops,['x3']);
  assert.equal(f.actions.length,0);
  assert.match(f.p.summary(),/paused by owner/);
});

test('browser setup requires a matching confirmed scope and respects offline goals',async()=>{
  const offline=fixture();
  assert.doesNotMatch(offline.say('start autopilot for retro: Run Firefox offline'),/may download/);
  const preview=fixture().say('start autopilot for retro: Run Firefox');
  assert.match(preview,/webkit, firefox/);
  assert.match(preview,/desktop and phone/);
  const f=fixture();f.enable('retro: Run Firefox');
  await f.tick();
  assert.equal(f.actions.length,2);
  const t=f.state.tasks.T1;
  t.status='planned';
  const job=f.state.autopilot.jobs.retro;
  assert.ok(t.workflow.checks.includes('layout'));
  assert.equal(pilot.eligible(job,t),true);
  delete job.engines; // approvals made before browser setup was offered
  assert.equal(pilot.eligible(job,t),false);
  t.workflow={checks:['unit','build','browser'],installFirefox:false};
  assert.equal(pilot.eligible(job,t),false);
  delete job.layoutCheck;
  assert.equal(pilot.eligible(job,t),true);
  assert.equal(pilot.eligible(job,{...t,repo:'bridges-app'}),false);
  assert.equal(pilot.eligible(job,{...t,plan:'NEEDS OWNER\n'+ready}),false);
  await pilot.repair({checkResults:[{status:'failed',reason:'missing prerequisite'}]},
    {allowed:()=>true,fix:assert.fail,save:assert.fail});
});

test('a saved active cycle requires review on restart',async()=>{
  const f=fixture(); f.enable('x3');
  let snapshot;
  await f.tick({handle:async()=>{snapshot=structuredClone(f.state);}});
  const restored=pilot.create({projects:tasks._test.PROJECTS,state:snapshot,save:()=>{},now:()=>999999});
  assert.match(restored.summary(),/interrupted/);
});

test('paid attempts count before launch, survive restart and spare manual work',async()=>{
  const f=fixture();
  f.p.configureBudget('2');
  f.enable('x3');
  let persisted;
  await f.tick({handle:async(cmd,ctx)=>{
    const task=f.state.tasks.T1={id:'T1',status:'planning'};
    ctx.register(task);
    f.p.reserve('unrelated');
    f.p.reserve('T1');
    f.p.reserve('T1');
    assert.throws(()=>f.p.reserve('T1'),/budget exhausted/);
    persisted=structuredClone(f.state);
    throw Error('external agent failed');
  }});
  assert.equal(persisted.autopilot.calls.length,2);
  const restored=pilot.create({state:persisted,projects:tasks._test.PROJECTS,now:()=>1001});
  restored.configureBudget('2');
  assert.equal(restored.available(),false);
  assert.match(restored.summary(),/next slot/);
  restored.reserve('T1');
  assert.equal(persisted.autopilot.calls.length,2);
  f.advance(86400000);
  assert.equal(f.p.available(),true);
});

test('budget exhaustion saves an eligible plan for the next paid slot',async()=>{
  const f=fixture();
  f.enable('hub');
  for(const setting of ['0','-1','invalid','100']) {
    f.p.configureBudget(setting);
    await f.tick();
    assert.equal(f.actions.length,0);
  }
  f.p.configureBudget('1');
  await f.tick({handle:async(cmd,ctx)=>{
    const t=f.state.tasks.T1={id:'T1',status:'planned',kind:'plan',profile:'owner',channel:'hq',
      training:'off',repo:ctx.pilot.repo,request:ctx.pilot.goal,plan:ready};
    ctx.register(t);
    t.workflow=require('../project-flow').propose(t);
    f.p.reserve(t.id);
  }});
  assert.match(f.p.summary(),/plan saved/);
  await f.tick();
  assert.equal(f.actions.length,0);
  f.advance(86400000);
  await f.tick();
  assert.deepEqual(f.actions,['approve T1']);
  assert.equal(f.state.autopilot.jobs.hub.count,1);
});

test('a completed plan deferred for foreground work survives restart without a second planning call',async()=>{
  const f=fixture();
  f.enable('x3');
  await f.tick({agentsReady:()=>false});
  assert.equal(f.actions.length,0);
  await f.tick({idle:()=>!f.actions.length});
  assert.match(f.p.summary(),/plan saved/);
  const state=structuredClone(f.state);
  const restored=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},now:()=>3000});
  assert.equal(restored.waitingForIdle(state.tasks.T1),true);
  const approvals=[];
  const tick=()=>restored.tick({owners:['1'],channel:'hq',idle:()=>true,notify:()=>{},
    handle:async cmd=>{approvals.push(cmd); state.tasks.T1.status='done';}});
  state.tasks.T2={status:'planned',repo:state.tasks.T1.repo};
  assert.equal(restored.waitingForIdle(state.tasks.T1),false);
  await tick();
  assert.deepEqual(approvals,[]);
  state.tasks.T2.dismissed=true;
  await tick();
  await tick();
  assert.deepEqual(approvals,['approve T1']);
  assert.equal(state.autopilot.jobs.x3.count,1);
  assert.equal(state.autopilot.starts.length,1);
});

test('changed or cancelled plans, pauses and expiration prevent deferred approvals',async()=>{
  for(const mutate of [
    f=>{f.state.tasks.T1.plan='different work\nREADY FOR LOCAL CHECKS';},
    f=>{f.state.tasks.T1.cancelRequested=true;},
    f=>{f.state.tasks.T1.plannedOn='new revision';},
    f=>f.say('pause autopilot'),
    f=>f.advance(8*86400000)
  ]) {
    const f=fixture();
    f.enable('hub');
    await f.tick({idle:()=>!f.actions.length});
    mutate(f);
    await f.tick();
    assert.equal(f.actions.length,1);
  }
});

test('queue separates a manual handoff from verified project checks and never copies private evidence',async()=>{
  const f=fixture();
  f.enable('x3');
  await f.tick();
  const t=f.state.tasks.T1,queue=()=>f.say('autopilot queue');
  assert.match(queue(),/waiting for merge · details T1 · review local branch/);
  t.review={result:'concern',note:'private reviewer text'};
  assert.match(queue(),/details T1 · resolve reviewer concern/);
  assert.doesNotMatch(queue(),/private reviewer text/);
  delete t.review;
  delete t.reviewRequired;
  for(const workflow of [undefined,{checks:['patch']}]){
    t.workflow=workflow;
    t.checkResults=[{key:'patch',status:'passed'}];
    assert.match(queue(),/project checks unverified · details T1 · run the project suite independently/);
    assert.match(f.p.decisions('hq','1'),/Run the project suite independently/);
    assert.doesNotMatch(f.p.summary(),/waiting for merge/);
  }
  t.channel='elsewhere';
  assert.doesNotMatch(queue(),/details T1/);
});

test('a manual correction leads to the replacement without automatic approval or goal credit',async()=>{
  const f=fixture();
  f.enable('hub');
  await f.tick();
  const a=f.state.tasks.T1;
  Object.assign(a,{n:1,machine:'jarvis',status:'superseded',revisedWith:'test exact limits'});
  const b=f.state.tasks.T2={id:'T2',n:2,repo:a.repo,machine:a.machine,profile:'owner',channel:'hq',
    kind:'plan',status:'planned',revisionOf:'T1'};
  const queue=()=>f.say('autopilot queue');
  assert.match(queue(),/revised manually.*details T2/);
  assert.match(f.p.decisions('hq','1'),/details T2/);
  for(const patch of [{profile:'other'},{channel:'other'},{repo:'other'},{dismissed:true},{machine:'pa-pc'},{autopilot:'another'}]){
    f.state.tasks.T2={...b,...patch};
    assert.doesNotMatch(queue(),/details T2/);
  }
  f.state.tasks.T2=b;
  delete b.revisionOf;
  b.request=a.request+". Revise the earlier plan (T1) with the owner's answers and changes: test exact limits Earlier plan: "+a.plan.replace(/\s+/g,' ').trim();
  assert.match(queue(),/details T2/);
  f.state.tasks.T3={...b,id:'T3',n:3};
  assert.doesNotMatch(queue(),/details T[23]/);
  delete f.state.tasks.T3;
  b.status='done';b.merged=true;
  const n=f.actions.length;
  f.advance();await f.tick();
  assert.equal(f.actions.length,n);
  assert.equal(f.state.autopilot.jobs.hub.task,'T1');
  assert.equal(b.autopilot,undefined);
});
test('queue labels an isolated Crease plan only on the Mac',async()=>{
  const f=fixture();
  f.enable('Crease on the Mac: verify ties in ranking');
  await f.tick();
  const t=f.state.tasks.T1;
  t.machine='jarvis';
  assert.match(f.say('autopilot queue'),/plan needs review · details T1 · inspect isolated Mac plan/);
  t.machine='pa-pc';
  assert.doesNotMatch(f.say('autopilot queue'),/isolated Mac plan/);
});

test('regression guidance follows the goal and project into independent review',async()=>{
  const t={autopilot:'pilot',profile:'owner',repo:'x3-discord-admin-ai',request:'duplicate confirmations',doneBy:'codex'};
  const lesson=extra=>pilot.verificationLesson({...t,...extra});
  assert.match(lesson({}),/two views of one plan/);
  for(const extra of [{request:'colors'},{repo:'server-hub'},{profile:'founders'},{autopilot:null}])assert.equal(lesson(extra),'');
  assert.match(lesson({repo:'server-hub',request:'autopilot queue'}),/one millisecond before.*temporary HOME/);
  assert.match(lesson({repo:'retro-game-platform',request:'browser isolation'}),/WebKit separately/);
  const crease={repo:'the-crease',request:'rank ties',isolatedCrease:true};
  assert.equal(lesson({...crease,machine:'pa-pc'}),'');
  assert.match(lesson({...crease,machine:'jarvis'}),/capped boost/);
  let prompt='';
  await pilot.review(t,{available:()=>true,diff:()=>'+test',run:async(_,p)=>{prompt=p;return 'CLEAR';}});
  assert.match(prompt,/at most one delivery per plan/);
});

test('queue preview follows actual starts, scopes goals and shows limits without changing state',async()=>{
  const f=fixture();
  f.enable('retro and x3 and bridges');
  const before=JSON.stringify(f.state);
  assert.match(f.say('What’s next on autopilot?'),/1\. x3 · plan and check[\s\S]*bridges · plan only/);
  assert.equal(f.say('project queue',{...owner,owner:false}),null);
  for(const diff of [{user:'other'},{channel:'other'}])
    assert.match(f.say('Which project is next?',{...owner,...diff}),/No standing goals/);
  assert.equal(JSON.stringify(f.state),before);
  await f.tick();
  assert.match(f.actions[0],/^plan x3 /);
  assert.match(f.say('Show me my project queue'),/Fresh starts allowed[\s\S]*1\. retro[\s\S]*x3 · waiting for merge/);
  f.p.configureBudget(0);
  assert.match(f.say('What can you work on next?'),/waiting for paid capacity/);
  f.advance();
  await f.tick();
  assert.equal(f.actions.length,2);
});

test('due setup retries yield to an untouched project and saved plans bypass the fresh-start delay',async()=>{
  const f=fixture();f.enable('x3 and hub');
  await f.tick({handle:async(cmd,c)=>c.waitForSetup('X3 Python')});
  f.advance(1800001);
  assert.match(f.say('autopilot queue'),/1\. hub[\s\S]*2\. x3 · retry planning/);
  await f.tick({idle:()=>!f.actions.length});
  assert.match(f.actions[0],/^plan hub /);
  assert.match(f.say('project queue'),/1\. hub · resume T1/);
  await f.tick();
  assert.equal(f.actions[1],'approve T1');
  f.advance();
  await f.tick();
  assert.match(f.actions[2],/^plan x3 /);
});

test('missing build setup preserves a planned task through restart without another planning charge',async()=>{
  const f=fixture(()=>[{label:'X3 Python',missing:true}]);
  f.enable('x3');
  await f.tick();
  assert.equal(f.actions.length,1);
  assert.match(f.say('project queue'),/plan saved.*X3 Python.*recheck 1\/2/);
  const state=structuredClone(f.state),job=state.autopilot.jobs.x3;
  let time=job.retryAt-1,missing=true;
  const p=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},now:()=>time,
    setup:()=>missing?[{label:'X3 Python',missing:true}]:[]});
  const actions=[];
  const tick=()=>p.tick({owners:['1'],channel:'hq',idle:()=>true,notify:()=>{},
    handle:async cmd=>{actions.push(cmd);state.tasks.T1.status='done';}});
  await tick();
  assert.equal(job.setupRetries,1);
  time++;
  await tick();
  assert.equal(job.retryAt,time+7200000);
  assert.equal(job.setupRetries,2);
  missing=false;
  await tick();
  assert.deepEqual(actions,[]);
  time=job.retryAt;
  await tick();await tick();
  assert.deepEqual(actions,['approve T1']);
  assert.equal(job.count,1);
  assert.equal(state.autopilot.starts.length,1);
  assert.equal(job.retryAt,undefined);
});

test('saved setup waits respect changes, permission failures, approval scope and retry caps',async()=>{
  for(const mode of ['changed','cancelled','paused','expired','permission','exhausted','legacy','budget','other work']){
    let missing=true;
    const f=fixture(()=>missing?[{label:'Vite',missing:mode!=='permission'}]:[]);
    f.enable('retro');
    const j=f.state.autopilot.jobs.retro;
    if(mode==='legacy')delete j.saveForSetup;
    if(mode==='exhausted')j.setupRetries=2;
    await f.tick();
    if(mode==='legacy'){
      assert.deepEqual(f.actions.slice(1),['approve T1']);
      continue;
    }
    if(['permission','exhausted'].includes(mode))assert.match(j.paused,/retained for review/);
    if(mode==='changed')f.state.tasks.T1.plannedOn='other';
    if(mode==='cancelled')f.state.tasks.T1.cancelRequested=true;
    if(mode==='paused')f.say('pause autopilot');
    if(mode==='expired')f.advance(8*86400000);
    if(mode==='budget')f.p.configureBudget(0);
    if(mode==='other work')f.state.tasks.T2={repo:j.repo,status:'planned'};
    missing=false;
    f.advance(1800001);
    await f.tick();
    assert.equal(f.actions.length,1,mode);
  }
});

test('X3 leads equal priorities and suggestions are short and filtered',async()=>{
  const f=fixture();
  f.enable('retro');
  f.enable('x3');
  await f.tick();
  assert.match(f.actions[0],/^plan x3 /);
  assert.deepEqual(pilot.nextSteps('NEXT: password=exampleexample\nNEXT: @everyone\nNEXT: first\nNEXT: second\nNEXT: third'),['first','second']);
});

test('a planning-only goal requires manual approval even with a ready marker',async()=>{
  const f=fixture(); f.enable('x3: plan only');
  await f.tick();
  assert.equal(f.actions.length,1);
  assert.match(f.p.summary(),/plan needs review/);
});

test('an empty test report cannot verify an unattended X3 change',async()=>{
  const f=fixture(); f.enable('x3');
  await f.tick();
  const task=f.state.tasks.T1;
  await require('../project-flow').verify(task,async()=>'',()=>{});
  assert.equal(task.checkResults[0].status,'unverified');
  await require('../project-flow').verify(task,async()=>'Ran 3 tests in 0.01s\nOK (skipped=3)',()=>{});
  assert.equal(task.checkResults[0].status,'unverified');
});

test('real Git copy, broken change, one repair and full Hub retest with a stand-in agent',async context=>{
  const prep=context.mock.method(require('../local-planning'),'shortlist',async(cfg,goal,files)=>{
    assert.ok(files.includes('jarvis-bot/value.js'));
    return {files:['jarvis-bot/value.js'],model:'fixture'};
  });
  const repo=path.join(home,'projects','server-hub');
  const remote=path.join(home,'origin');
  fs.mkdirSync(path.join(repo,'jarvis-bot'),{recursive:true});
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','--bare',remote);
  git('init','-b','main');
  git('remote','add','origin',remote);
  fs.writeFileSync(path.join(repo,'jarvis-bot','sample.test.js'),"require('node:assert').equal(require('./value'), 1)");
  fs.writeFileSync(path.join(repo,'jarvis-bot','value.js'),'module.exports=1');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@localhost','commit','-m','base');
  git('push','origin','main');
  const calls=[],reports=[];
  tasks._test.hooks.runAuto=async({cwd,prompt,write,order})=>{
    calls.push(prompt);
    if(!write && calls.length>1) {
      assert.deepEqual(order,['claude']);
      assert.match(prompt,/module.exports=1;/);
      assert.match(prompt,/Compare the original request/);
      return {agent:'claude',out:'CLEAR jarvis-bot/value.js:1 - Restores the tested export.'};
    }
    if(!write) {
      assert.match(prompt,/Unverified local file suggestions.*jarvis-bot\/value.js/);
      return {agent:'codex',out:'NEXT: Check another edge case\n'+ready};
    }
    assert.doesNotMatch(prompt,/Check another edge case/);
    fs.writeFileSync(path.join(cwd,'jarvis-bot','value.js'),calls.length===2?'module.exports=2':'module.exports=1;');
    return {agent:'codex',out:'Changed: value'};
  };
  const p=tasks.autopilot;
  p.command('start autopilot for hub',owner);
  p.command('confirm autopilot',owner);
  p.configureBudget(3);
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  const t=tasks._test.state().tasks.T1;
  assert.equal(t.review?.result,'unavailable',JSON.stringify(reports));
  assert.equal(calls.length,3);
  assert.match(reports[0],/review retry/);
  const job=tasks._test.state().autopilot.jobs.hub;
  job.reviewWait.at=Date.now()-1;
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.equal(calls.length,3);
  p.configureBudget(12);
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.equal(job.count,1);
  assert.equal(job.reviewWait,undefined);
  assert.equal(t?.status,'done',JSON.stringify([reports,t?.error]));
  assert.equal(calls.length,4);
  assert.equal(t.review.result,'clear');
  assert.match(p.command('How is Hub doing?',owner),/Proposed next · Check another edge case/);
  t.review.result='concern';
  assert.match(tasks.dailyDigest(),/review concern/);
  assert.match(p.summary(),/review needs attention/);
  t.review.result='clear';
  assert.match(calls[2],/Jarvis tests failed/);
  assert.equal(t.repair.before[0].status,'failed');
  assert.equal(t.repair.before[0].reason,'assertion failed');
  assert.equal(t.repair.before[0].counts.total,1);
  assert.equal(t.checkResults[0].counts.total,1);
  assert.equal(t.checkedHead,git('rev-parse','jarvis/T1'));
  assert.equal(t.checkedTree,git('rev-parse','jarvis/T1^{tree}'));
  assert.equal(t.repair.beforeHead,git('rev-parse','jarvis/T1^'));
  assert.equal(require('../repair-evidence').recovered(t),true);
  assert.match(tasks.dailyDigest(),/Local file suggestions · 1\/1/);
  assert.equal(t.checkResults[0].status,'passed');
  assert.match(reports[1],/review retry · waiting for merge/);
  assert.equal(t.training,'off');
  assert.equal(git('status','--porcelain'),'');
  assert.equal(git('ls-remote','--heads','origin').split('\n').length,1);
  assert.equal(git('rev-list','--count','main..jarvis/T1'),'2');
  t.merged=true;
  tasks._test.state().autopilot.starts=[];
  let reviews=0,writes=0;
  tasks._test.hooks.runAuto=async({cwd,prompt,write,order})=>{
    if(!write && !writes) {
      assert.match(prompt,/Merged milestones/);
      assert.match(prompt,/Check another edge case/);
      return {agent:'codex',out:ready};
    }
    if(!write) {
      assert.deepEqual(order,['claude']);
      reviews++;
      return {agent:'claude',out:reviews===1?'BUG jarvis-bot/value.js:1 - Assigns to an undeclared global.':'CLEAR jarvis-bot/value.js:1 - Prevents assignment to the global.'};
    }
    writes++;
    if(writes===2) assert.match(prompt,/Reviewer evidence .*undeclared global/);
    fs.writeFileSync(path.join(cwd,'jarvis-bot','value.js'),writes===1?'module.exports=leak=1;':'module.exports=1;');
    return {agent:'codex',out:'Changed: value'};
  };
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  const second=tasks._test.state().tasks.T2;
  assert.equal(prep.mock.callCount(),2);
  assert.match(p.budget(),/9\/12 paid attempts/);
  assert.equal(second.status,'done',second.error);
  assert.equal(writes,2);
  assert.equal(reviews,2);
  assert.equal(second.repair.review.location,'jarvis-bot/value.js:1');
  assert.notEqual(second.repair.review.head,second.review.head);
  assert.equal(second.review.head,git('rev-parse','jarvis/T2'));
  assert.equal(second.checkResults[0].status,'passed');
  assert.match(p.command('How is Hub doing on autopilot?',owner),/T1 · merged[\s\S]*T2 · done.*review repair.*review clear/);
  assert.match(p.command('How’s Hub doing?',owner),/2\/3 cycles/);
  assert.equal(p.command('How is Retro doing?',owner),null);
  assert.doesNotMatch(p.command('autopilot status hub',{...owner,user:'other'}),/T1/);
  assert.equal(git('ls-remote','--heads','origin').split('\n').length,1);
  second.merged=true;
  tasks._test.state().autopilot.starts=[];
  tasks._test.hooks.runAuto=assert.fail;
  fs.writeFileSync(path.join(repo,'owner.txt'),'unfinished');
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.match(reports.at(-1),/local changes/);
  assert.equal(calls.length,4);
  fs.unlinkSync(path.join(repo,'owner.txt'));
  // A plan can sit in the queue while the environment changes. Check again
  // before spending a builder call, even if the Git revision is unchanged.
  const setup=require('../project-setup'),inspect=setup.inspect;
  const probe=context.mock.method(setup,'inspect',(name,opts)=>
    opts.dir===repo?inspect(name,opts):[{label:'Node runtime',missing:true}]);
  let planned=0;
  tasks._test.hooks.runAuto=async({write})=>{
    assert.equal(write,false);
    planned++;
    return {agent:'codex',out:ready};
  };
  tasks._test.state().autopilot.starts=[];
  p.command('start autopilot for hub',owner);
  p.command('confirm autopilot',owner);
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.equal(planned,1);
  assert.match(reports.at(-1),/setup changed before build.*Node runtime/);
  assert.match(p.budget(),/10\/12 paid attempts/);
  probe.mock.restore();
  tasks._test.hooks.runAuto=assert.fail;
  fs.renameSync(path.join(repo,'jarvis-bot'),path.join(repo,'other'));
  git('add','-A');
  git('-c','user.name=Test','-c','user.email=test@localhost','commit','-m','move tests');
  git('push','origin','main');
  tasks._test.state().autopilot.starts=[];
  p.command('start autopilot for hub',owner);
  p.command('confirm autopilot',owner);
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.match(reports.at(-1),/setup required/);
  assert.match(reports.at(-1),/Hub test directory · recheck 1\/2/);
  assert.equal(calls.length,4);
  const original=t.checkedHead,wt=path.join(home,'work','T1');
  const local=(...args)=>git('-C',wt,...args);
  const change=()=>local('-c','user.name=Test','-c','user.email=test@localhost','commit','--allow-empty','-m','later change');
  change();
  const previewed=local('rev-parse','HEAD');
  assert.notEqual(previewed,original);
  const replies=[];
  await tasks.handle('push T1','owner',{},async message=>{
    replies.push(message);
    if(message.includes('changed since testing'))change();
  },{channel:'hq'});
  assert.match(replies[0],/changed since testing/);
  assert.equal(git('--git-dir='+remote,'rev-parse','refs/heads/jarvis/T1'),previewed);
  assert.notEqual(local('rev-parse','HEAD'),previewed);
});

test('missing setup rechecks survive restart and resume the original goal within daily limits',async()=>{
  const f=fixture();f.enable('x3');
  await f.tick({handle:async(cmd,c)=>assert.equal(c.waitForSetup('X3 Python'),true)});
  const state=structuredClone(f.state),j=state.autopilot.jobs.x3;
  assert.equal(j.count,0);
  assert.equal(state.autopilot.starts.length,1);
  assert.equal(state.autopilot.calls,undefined);
  let time=1800000;
  const restored=pilot.create({state,projects:tasks._test.PROJECTS,save:()=>{},now:()=>time});
  const actions=[];
  const run=()=>restored.tick({owners:['1'],channel:'hq',idle:()=>true,notify:()=>{},handle:async(cmd,c)=>{
    actions.push(cmd);
    const t=state.tasks.T1={id:'T1',status:'planned',profile:'owner',channel:'hq',repo:j.repo,kind:'plan',request:j.goal,plan:'GOAL COMPLETE\nEVIDENCE: tests/check.js passes\nVERIFY: inspect the passing run'};
    c.register(t);
    assert.equal(c.waitForSetup('X3 Python'),false);
  }});
  await run();assert.equal(actions.length,0);
  time+=1001;
  await run();
  assert.deepEqual(actions,['plan x3 '+j.goal]);
  assert.equal(j.count,1);
  assert.equal(j.paused,'agent reports goal complete');
});

test('setup waits are bounded, independent of paid retries and never override a pause',async()=>{
  const f=fixture();f.enable('x3');
  const j=f.state.autopilot.jobs.x3,delays=[];
  const miss=async(cmd,c)=>{
    assert.equal(c.waitForSetup('/private/path'),false);
    if(!c.waitForSetup('X3 tests'))c.pilot.paused='setup required';
    else delays.push(j.retryAt-j.started);
  };
  for(const delay of [1800000,7200000,7200000]){
    await f.tick({handle:miss});f.advance(delay);
  }
  assert.deepEqual(delays,[1800000,7200000]);
  assert.equal(j.paused,'setup required');
  assert.equal(j.retried,undefined);
  for(const mode of ['pause','legacy','planning','expire']){
    const g=fixture();g.enable(mode==='planning'?'bridges':'hub');
    const job=Object.values(g.state.autopilot.jobs)[0];
    if(mode==='legacy')delete job.setupRecovery;
    if(mode==='expire')job.until=100000;
    let deferred;
    await g.tick({handle:async(cmd,c)=>{deferred=c.waitForSetup('Hub test directory');}});
    assert.equal(deferred,mode==='pause');
    if(mode==='pause')g.say('pause autopilot');
    g.advance(7200000);await g.tick();
    assert.deepEqual(g.actions,[]);
  }
});

test('only an added line can trigger a review repair and prior approvals keep their limits',async()=>{
  const task={files:['a.js'],checkResults:[{key:'hub',status:'passed'}]};
  const diff=()=>['diff --git a/a.js b/a.js','--- a/a.js','+++ b/a.js','@@ -2,2 +2,2 @@',' context','-old','+new'].join('\n');
  for(const location of ['a.js:2','other.js:3','a.js:4','a.js:3']) {
    task.review=await pilot.review(task,{available:()=>true,diff,run:async()=>'BUG '+location+' - Wrong value.'});
    assert.equal(Boolean(task.review.location),location==='a.js:3');
  }
  const opts={allowed:()=>true,save:assert.fail,fix:assert.fail,verify:assert.fail};
  assert.equal(await pilot.repair(task,opts),false);
  assert.equal(await pilot.repair(task,{...opts,reviewRepair:true,allowed:()=>false}),false);
  task.repair={};
  assert.equal(await pilot.repair(task,{...opts,reviewRepair:true}),false);
});

test('agent selection and milestones stay within owner project boundaries',()=>{
  const task={repo:'server-hub',channel:'hq',profile:'owner',autopilot:'goal',status:'done',merged:true,kind:'plan',approvedBy:'Autopilot',
    workflow:{checks:['hub']},checkResults:[{key:'hub',status:'passed'}]};
  const rows=Array.from({length:6},(_,n)=>({...task,id:'T'+n,n,doneBy:n<3?'claude':'codex',repair:n<3?{finished:1}:null}));
  assert.equal(pilot.builder(task,rows),'codex');
  assert.match(pilot.builderChoice(task,rows).reason,/codex 3\/3 · claude 0\/3/);
  for(const patch of [{cancelRequested:true},{profile:'founder'},{approvedBy:'owner'},
    {workflow:{checks:['hub','browser']}},{checkedHead:'different'},{reviewRequired:true},
    {checkResults:[{key:'hub',status:'failed',reason:'disk full'}]},
    {checkResults:[{key:'hub',status:'passed',retry:'database busy'}]},
    {repair:{before:[{key:'hub',retry:'port in use'}]}}]){
    assert.equal(pilot.builder(task,[{...rows[0],...patch},...rows.slice(1)]),undefined,JSON.stringify(patch));
  }
  assert.equal(pilot.builder(task,[{...rows[0],merged:false,checkResults:[{key:'hub',status:'failed',reason:'assertion failed'}]},...rows.slice(1)]),'codex');
  assert.equal(pilot.builder(task,rows.slice(1)),undefined);
  assert.equal(pilot.builder({...task,channel:'elsewhere'},rows),undefined);
  assert.match(pilot.roadmap(task,rows),/T0.*repair attempted/);
  const extended=pilot.roadmap(task,[...rows,{...task,n:6,id:'T6'},{...task,n:7,id:'T7',profile:'founder'}]);
  assert.match(extended,/latest six of 7/);
  assert.doesNotMatch(extended,/T0|T7/);
  assert.equal(pilot.roadmap({...task,autopilot:'new'},rows),'');
});

test('T88 preflight explains why no reviewer ran without disclosing the diff or falling back',async()=>{
  for(const [diff,reason,label] of [['+const fixture="token'+'=synthetic-fixture";','sensitive',/secret check/],
    ['  ','empty',/No patch/],['+'.repeat(24001),'large',/24,000/]]){
    let calls=0;
    const run=async()=>{calls++;return 'CLEAR';};
    const r=await pilot.review({doneBy:'claude'},{available:()=>true,diff:()=>diff,run,local:run,fallback:true});
    assert.equal(calls,0);
    assert.equal(r.result,'manual review required');
    assert.equal(r.skipped,reason);
    const line=pilot.reviewLine({...r,note:'private raw data'});
    assert.match(line,/Reviewer did not run/);
    assert.match(line,label);
    assert.doesNotMatch(line,/private|synthetic-fixture|codex|claude/i);
    assert.equal(require('../repair-evidence').verified({status:'done',review:r,reviewRequired:true}),false);
  }
});
test('review fails closed on unavailable agents, sensitive diffs and ambiguous responses',async()=>{
  const opts={available:()=>true,diff:()=>'+value',run:async()=>'CLEAR except for one regression'};
  assert.equal((await pilot.review({},opts)).result,'concern');
  assert.equal((await pilot.review({},{...opts,diff:()=>'+password=exampleexample',run:assert.fail})).result,'manual review required');
  assert.equal((await pilot.review({},{...opts,available:()=>false,run:assert.fail})).result,'unavailable');
});

test('WebKit setup runs only on a missing binary and cancellation stops installation',async()=>{
  const flow=require('../project-flow');
  const calls=[];
  const execute=async(bin,source,args)=>{calls.push(args);return calls.length===3?'present':'missing';};
  const dirs={node:'node',source:'shared',stopped:()=>false};
  assert.equal(await flow.prepareBrowser('webkit',execute,dirs),true);
  assert.deepEqual(calls[1],['node_modules/@playwright/test/cli.js','install','webkit']);
  assert.deepEqual(calls[2],calls[0]);
  await assert.rejects(flow.prepareBrowser('webkit',execute,{...dirs,stopped:()=>calls.length===4}),/Cancelled/);
  await assert.rejects(flow.prepareBrowser('chrome',execute,dirs),/Unknown/);
  assert.equal(calls.length,4);
  await assert.rejects(flow.prepareBrowser('webkit',async()=>'missing',dirs),/missing after setup/);
});
test('one preview covers selected projects and never expands plan-only permissions',async()=>{
  const f=fixture();
  const preview=f.say('Keep working on Retro, Bridges and X3 automatically: improve reliability');
  assert.match(preview,/local checks for retro, x3/);
  assert.match(preview,/Read-only plans for bridges/);
  f.say('confirm autopilot');
  assert.deepEqual(Object.keys(f.state.autopilot.jobs),['retro','bridges','x3']);
  for(let i=0;i<3;i++){await f.tick(); f.advance();}
  assert.deepEqual(f.actions,['plan x3 improve reliability','approve T1','plan retro improve reliability','approve T2','plan bridges improve reliability']);
  for(const target of ['hub and hub','x3 then bad','retro and all','hub then retro and x3']){
    f.say('start autopilot for hub');
    assert.match(f.say('start autopilot for '+target),/Choose/);
    assert.match(f.say('confirm autopilot'),/No current/);
  }
});
test('new editable handoffs require the original suite and independent review on the merged revision',async()=>{
  for(const patch of [{review:null},{checkResults:[]},{goalReview:false},{cancelRequested:true},
    {request:'changed'},{workflow:{checks:[]}},{mergedHead:undefined},{mergedHead:'c'.repeat(40)}]){
    const f=fixture();
    f.enable('x3 then hub');
    await f.tick();
    const t=f.state.tasks.T1;
    Object.assign(t,{merged:true,mergedHead:t.checkedHead},patch);
    f.advance();
    assert.match(f.say('project queue'),/waiting for verified x3 merge/);
    assert.match(f.say('project queue'),/details T1/);
    assert.equal(f.p.dashboard('hq','1').goals.hub.phase,'Verify prerequisite');
    await f.tick();
    assert.ok(!f.actions.some(cmd=>cmd.startsWith('plan hub')));
  }
  const old=fixture();
  old.enable('x3 then hub');
  delete old.state.autopilot.jobs.hub.after.verifyMerge;
  await old.tick();old.advance();await old.tick();old.state.tasks.T1.merged=true;
  await old.tick();
  assert.ok(!old.actions.some(cmd=>cmd.startsWith('plan hub')));
  assert.match(old.state.autopilot.jobs.hub.paused,/Security hold/);
});
test('planning-only dependencies keep manual merges and reject cancelled work',async()=>{
  const f=fixture();
  f.enable('bridges then x3');
  await f.tick();f.advance();
  Object.assign(f.state.tasks.T1,{status:'done',merged:true,cancelRequested:true});
  assert.match(f.say('project queue'),/goal or task changed/);
  delete f.state.tasks.T1.cancelRequested;
  await f.tick();
  assert.ok(f.actions.some(cmd=>cmd.startsWith('plan x3')));
});
test('ordered projects wait for their own exact predecessor and survive unrelated merges',async()=>{
  const f=fixture();
  assert.match(f.say('start autopilot for retro then x3 then bridges'),/retro → x3 → bridges/);
  f.say('confirm autopilot');
  await f.tick(); f.advance();
  assert.match(f.actions[0],/^plan retro/);
  f.state.tasks.fake={...f.state.tasks.T1,autopilot:'different',merged:true};
  await f.tick();
  assert.equal(f.actions.length,2);
  f.state.tasks.T1.merged=true;
  f.state.tasks.T1.mergedHead=f.state.tasks.T1.checkedHead;
  await f.tick(); f.advance();
  assert.match(f.actions[2],/^plan x3/);
  f.enable('x3');
  assert.match(f.say('how is bridges doing?'),/prerequisite changed/);
  assert.match(f.say('how is x3 doing?'),/waiting for T2/);
});
test('separate goals keep restrictions, downloads and proposed work with the intended project', async()=>{
  const f=fixture();
  const preview=f.say('Keep working automatically on X3: plan only for booking; Retro: test saves offline; Bridges: improve forms');
  assert.match(preview,/Read-only plans for x3, bridges/);
  assert.doesNotMatch(preview,/may download/);
  f.say('confirm autopilot');
  for(let i=0;i<3;i++){await f.tick();f.advance();}
  assert.deepEqual(f.actions,['plan x3 plan only for booking','plan retro test saves offline','approve T2','plan bridges improve forms']);
  assert.match(f.say('What’s blocked?'),/review plan/);
  assert.doesNotMatch(f.say('What’s blocked?'),/booking|saves|forms/);
  assert.equal(f.p.decisions('other'),'');
  for(const msg of ['x3: fix; x3: review','x3: improve; hub: password=exampleexample','x3: fix; broken']){
    f.say('start autopilot for '+msg);
    assert.match(f.say('confirm autopilot'),/No current/);
  }
});
test('network planning recovery waits, persists and never retries twice or bypasses pauses', async()=>{
  const f=fixture();f.enable('hub');
  const fail=async(cmd,c)=>c.defer('temporary Git outage');
  await f.tick({handle:fail});
  assert.match(f.say('what needs my attention'),/retry when idle/);
  f.advance();await f.tick();assert.equal(f.actions.length,0);
  f.advance();
  const cloned=JSON.parse(JSON.stringify(f.state));
  const restored=pilot.create({state:cloned,projects:tasks._test.PROJECTS,save:()=>{},now:()=>1900000});
  await restored.tick({channel:'hq',owners:['1'],idle:()=>true,notify:()=>{},handle:fail});
  assert.match(restored.summary(),/review setup/);
  assert.equal(cloned.autopilot.jobs.hub.count,2);
  f.say('pause autopilot hub');await f.tick();
  assert.equal(f.actions.length,0);
  for(const msg of ['permission denied','could not resolve hostname: authentication denied','local changes','invalid branch']){
    assert.equal(pilot.temporaryFetch(Error(msg)),false);
  }
  assert.equal(pilot.temporaryFetch(Error('Could not resolve host: github.com')),true);
});
test('a limit retries read-only planning only after capacity returns',async()=>{
  const f=fixture();f.enable('x3');
  await f.tick({handle:async(cmd,c)=>{
    const t=f.state.tasks.T88={id:'T88',status:'failed',approved:true};
    c.register(t);
    assert.equal(c.defer('agent limit'),false);
    delete t.approved;
    assert.equal(c.defer('agent limit'),true);
  }});
  f.advance(1900000);
  await f.tick({agentsReady:()=>false});assert.equal(f.actions.length,0);
  await f.tick();assert.match(f.actions[0],/^plan x3/);
});

test('standalone goals require proof and bind verification to the unchanged report',async()=>{
  for(const valid of [true,false]){
    const f=fixture();
    f.enable('hub');
    await f.tick({handle:async(cmd,c)=>{
      const t=f.state.tasks.T1={id:'T1',profile:'owner',channel:'hq',repo:c.pilot.repo,kind:'plan',
        status:'planned',request:c.pilot.goal,plan:'GOAL COMPLETE'+(valid?'\nEVIDENCE: tests/check.js passes\nVERIFY: inspect the passing run':'')};
      c.register(t);
    }});
    if(valid){
      assert.match(f.reports[0],/inspect the passing run/);
      assert.match(f.say('accept completion T1'),/Owner verified hub/);
      f.state.tasks.T1.plan+=' again';
      assert.match(f.p.summary(),/completion evidence changed/);
    }else assert.match(f.reports[0],/missing evidence/);
    assert.match(f.say('accept completion T1'),/No matching/);
  }
});

test('teaching shares the paid cap, alternates available teachers, reserves before launch and leaves a slot',()=>{
  let time=1,saves=0;
  const state={tasks:{}};
  const open=()=>pilot.create({state,now:()=>time,save:()=>{saves++;return true;}});
  const p=open(),yes=()=>true;
  p.configureBudget(1);
  assert.equal(p.reserveTeacher(yes),null);
  p.configureBudget(3);
  assert.equal(p.reserveTeacher(()=>false),null);
  assert.equal(p.reserveTeacher(yes),'claude');
  const restart=open();
  assert.equal(restart.reserveTeacher(yes),'codex');
  assert.equal(restart.reserveTeacher(yes),null);
  assert.equal(saves,2);
  assert.equal(state.autopilot.calls.length,2);
  time+=86400001;
  assert.equal(restart.reserveTeacher(a=>a==='codex'),'codex');
  assert.equal(pilot.create({state,save:()=>false,now:()=>time}).reserveTeacher(yes),null);
});
