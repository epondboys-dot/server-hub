'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-flow-'));
process.env.HOME=process.env.USERPROFILE=home;
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const flow=require('../project-flow');
const tasks=require('../tasks');
const make=(repo='retro-game-platform',request='Check Firefox')=>({repo,request,profile:'owner',kind:'plan',channel:'hq',id:'T65',n:65,plan:'Run relevant local checks.'});

test('approval names the machine and checks, and respects restrictions',()=>{
  const t=make();
  assert.match(flow.preview(flow.propose(t)),/download if missing/);
  assert.equal(flow.propose({...t,originalMessage:'Do not install anything.'}).installFirefox,false);
  assert.equal(flow.propose({...t,request:'Skip Firefox.'}).checks.includes('firefox'),false);
  assert.equal(flow.propose({...t,request:'Do not run tests.'}),null);
  assert.equal(flow.propose({...t,kind:'look'}),null);
  assert.equal(flow.propose({...t,profile:'x3-staff'}),null);
  assert.equal(flow.propose(make('unknown')),null);
  for (const [repo,check] of Object.entries({'server-hub':'hub','the-crease':'crease','lax-sixes':'sixes','x3-discord-admin-ai':'x3','bridges-app':'patch','ai-daytrading-bot':'patch'})) {
    assert.deepEqual(flow.propose(make(repo)).checks,[check]);
  }
});

test('scope comes from the owner, with separate browser and install limits',()=>{
  const t=make();
  assert.deepEqual(flow.propose({...t,request:'Move past Firefox tests.'}).checks,['unit','build','browser']);
  assert.equal(flow.propose({...t,request:'Continue working',plan:'Run Firefox.'}).checks.includes('firefox'),false);
  for (const request of ['Run Firefox, no downloads','Test Firefox offline','Check Firefox. Do not install anything.']) {
    const plan=flow.propose({...t,request});
    assert.ok(plan.checks.includes('firefox'));
    assert.equal(plan.installFirefox,false);
  }
  assert.equal(flow.propose({...t,multiProject:true}).installFirefox,false);
  assert.equal(tasks.isTaskCommand('approve the retro plan'),false);
  assert.equal(tasks.isTaskCommand('approve T65'),true);
});

test('Hub verification runs a real child with private home and stripped environment',async()=>{
  const wt=fs.mkdtempSync(path.join(home,'branch-'));
  fs.mkdirSync(path.join(wt,'jarvis-bot'));
  const file=path.join(wt,'jarvis-bot','sample.test.js');
  const t=make('server-hub');
  t.workflow=flow.propose(t);
  process.env.JARVIS_PRIVATE_TEST='private';
  fs.writeFileSync(file,`require('node:test')('isolated',()=>{
    if (process.env.JARVIS_PRIVATE_TEST || process.env.HOME===${JSON.stringify(home)} || !process.env.HOME) throw Error('bad environment');
  });`);
  await tasks._test.verifyProject(t,{},wt);
  assert.match(flow.report(t),/Jarvis tests passed/);
  fs.writeFileSync(file,"throw Error('private')");
  await tasks._test.verifyProject(t,{},wt);
  assert.match(flow.report(t),/Jarvis tests failed/);
  assert.doesNotMatch(flow.report(t),/private/);
  delete process.env.JARVIS_PRIVATE_TEST;
});

test('manual and autonomous runs require evidence, including skipped and flaky results',async()=>{
  assert.deepEqual(flow.testEvidence('x3','Ran 4 tests in 1s\nOK (skipped=2)'),{status:'passed',passed:2,skipped:2});
  assert.equal(flow.testEvidence('browser','2 flaky\n12 passed (1m)').status,'failed');
  assert.equal(flow.testEvidence('unit','# pass 5\n# fail 1\n# cancelled 0').status,'failed');
  assert.equal(flow.testEvidence('hub','ℹ pass 52\nℹ fail 0').passed,52);
  assert.equal(flow.testEvidence('firefox','\x1b[32m  14 passed\x1b[0m (2m)').passed,14);
  for(const autopilot of [undefined,'goal']){
    const t={...make(),autopilot};
    t.workflow=flow.propose(t);
    await flow.verify(t,async()=>'',()=>{});
    assert.deepEqual(t.checkResults.map(r=>r.status),['unverified','passed','unverified','unverified']);
  }
});

test('an empty test suite does not earn a pass',async()=>{
  const t=make('x3-discord-admin-ai');
  t.workflow=flow.propose(t);
  await flow.verify(t,async()=>'Ran 0 tests in 0.0s',()=>{});
  assert.match(flow.report(t),/unverified/);
});

test('Firefox is provisioned only for a missing binary in an approved run',async()=>{
  const dirs={source:'main',wt:'copy',node:'node',helper:'helper',stopped:()=>false};
  for (const [allow,probe,expected] of [[true,'missing',4],[true,'present',2],[false,'missing',1]]) {
    const calls=[];
    const run=async(bin,dir,args)=>{calls.push({bin,dir,args});return calls.length===3?'present':probe;};
    await flow.retroCheck('firefox',allow,run,dirs);
    assert.equal(calls.length,expected);
    assert.equal(calls.at(-1).dir,'copy');
    if (expected===4) assert.deepEqual(calls[1],{bin:'node',dir:'main',args:['node_modules/@playwright/test/cli.js','install','firefox']});
  }
  await assert.rejects(flow.retroCheck('other',true,assert.fail,dirs),/Unknown/);
});

test('one scoped resource retry per cycle, without install or raw error storage',async()=>{
  const t={...make(),autopilot:'goal'};
  t.workflow=flow.propose(t);
  const calls=[];
  await flow.verify(t,async(key,install)=>{
    calls.push([key,install]);
    if(calls.length===1 || key==='browser') throw Error('EADDRINUSE private');
    return '4 passed';
  },()=>{},{retry:true,wait:async()=>{}});
  assert.deepEqual(calls.map(c=>c[0]),['unit','unit','build','browser','firefox']);
  assert.equal(calls[1][1],false);
  assert.match(flow.report(t),/4 passed.*retried after port in use.*WebKit failed/);
  assert.doesNotMatch(JSON.stringify(t),/private/);
});

test('automatic retries respect scope, cancellation, existing approvals and repair limits',async()=>{
  for(const mode of ['cancel','expire','change','manual','old','repair','defect','unknown','remote','disk']){
    const t=make(mode==='remote'?'lax-sixes':'x3-discord-admin-ai');
    if(mode!=='manual') t.autopilot='goal';
    if(mode==='repair') t.repair={};
    t.workflow=flow.propose(t);
    let calls=0,live=true;
    const run=flow.verify(t,async()=>{
      calls++;
      throw Error(({defect:'AssertionError',unknown:'private',disk:'ENOSPC EBUSY'})[mode] || 'EBUSY');
    },()=>{},{allowed:()=>live,retry:mode!=='old',wait:async()=>{
      if(mode==='cancel')t.cancelRequested=true;
      if(mode==='expire')live=false;
      if(mode==='change')t.request='No tests';
    }});
    if(['cancel','expire','change'].includes(mode))await assert.rejects(run,/Cancelled|Scope changed/);
    else await run;
    assert.equal(calls,1,mode);
    if(mode==='unknown')assert.equal(require('../check-diagnostics').canRepair(t.checkResults),false);
  }
});

test('independent checks continue, cancellation stops work, raw output stays private',async()=>{
  const t=make();
  t.workflow=flow.propose(t);
  const run=async key=>{if (key==='build') throw Error('test-private');return '12 passed';};
  await flow.verify(t,run,()=>{});
  assert.equal(t.checkResults.length,4);
  assert.match(flow.report(t),/build failed.*Firefox passed/);
  assert.doesNotMatch(JSON.stringify(t),/test-private/);
  await assert.rejects(flow.verify(t,async()=>{t.cancelRequested=true;},()=>{}),/Cancelled/);
  assert.equal(t.checkResults.length,1);
  t.workflow.checks.push('unknown');
  await assert.rejects(flow.verify(t,assert.fail,()=>{}),/scope changed/);
});

test('follow-ups stay on the same project and channel, and continue plans without approving',async()=>{
  const state=tasks._test.state();
  const received=[],answers=[];
  tasks._test.hooks.handle = async cmd=>received.push(cmd);
  const last={...make(),status:'done',empty:true,summary:'Firefox and Playwright unavailable'};
  state.tasks={T65:last,T66:{...last,id:'T66',n:66,channel:'other',summary:'private'}};
  state.focus={hq:last.repo};
  const ask=text=>tasks.converse(text,'owner',{},s=>answers.push(s),{ownerProfile:true,channel:'hq'});
  await ask('How did that go?');
  assert.match(answers[0],/T65.*no changes/);
  assert.doesNotMatch(answers[0],/private/);
  await ask('Keep going');
  assert.match(received[0],/^plan retro .*T65/);
  const hints=flow.context({...last,id:'T67'},Object.values(state.tasks));
  assert.match(hints,/firefox, playwright/);
  assert.doesNotMatch(hints,/private|T66/);
  state.focus.hq='server-hub';
  await ask('What happened with retro?');
  assert.match(answers.at(-1),/T65/);
  assert.equal(state.focus.hq,last.repo);
  last.workflow=flow.propose(last);
  last.status='planned';
  last.created=new Date().toISOString();
  await ask('continue');
  assert.equal(received.length,1);
  state.focus.hq='server-hub';
  await ask('go');
  assert.equal(received.length,1);
  await ask('go ahead and keep working on retro');
  assert.equal(received.length,1);
  await ask('go ahead with the retro plan');
  assert.equal(received[1],'approve T65');
  state.tasks.T67={...last,id:'T67',n:67};
  await ask('approve the retro plan');
  assert.equal(received.length,2);
  assert.match(answers.at(-1),/confirm the task number/);
});

test('Retro full browser checks have separate limits and never convert a timeout into a pass',async()=>{
  const t=make(),calls=[];
  t.workflow=flow.propose(t);
  await flow.verify(t,key=>flow.retroCheck(key,false,async(bin,dir,args,minutes)=>{
    calls.push([args[0],minutes]);
    if(args[0]==='browser')throw Error('time limit');
    return '9 passed';
  },{helper:'retro-test',wt:'fixture',stopped:()=>false}),()=>{});
  assert.deepEqual(calls,[['test',10],['build',10],['browser',45],['firefox',45]]);
  assert.match(flow.report(t),/WebKit failed.*Firefox passed/);
  assert.match(require('../check-diagnostics').advice(t.checkResults),/affected spec separately/);
});
