'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const {analyze}=require('../project-outcomes');
const pilot=require('../autopilot');
const now=Date.parse('2026-12-11T12:00:00Z');
const ago=days=>new Date(now-days*86400000).toISOString();
const scope={channel:'hq',repo:'x3-discord-admin-ai',now};
test('an absent suite replaces yesterday’s passing result with an explicit alert',()=>{
  const report=analyze([build(1,1),build(2,0,{workflow:{checks:['x3']},checkResults:undefined})],scope);
  assert.match(report.issues.join(' '),/T2 · missing results for X3 unit tests/);
  assert.match(report.lines.join(' '),/Last checks T2 · missing results/);
  assert.doesNotMatch(report.lines.join(' '),/Last checks T1/);
});

test('all project modes appear, while local planning requires a disclosed local goal',()=>{
  const names=['x3','retro','hub','bridges','trading','bridges-test','sixes','crease'];
  const projects=Object.fromEntries(names.map(n=>[n,n]));
  const state={tasks:{T7:build(7,0,{repo:'bridges',status:'planned',checkResults:[]}),
    T8:build(8,0,{repo:'bridges',profile:'bridges-founders'}),
    T9:build(9,0,{repo:'bridges',channel:'private'})}};
  const p=pilot.create({state,projects,now:()=>now,save:()=>{}});
  const owner={channel:'hq',user:'1',owner:true};
  const report=p.command('How are my projects doing?',owner);
  for(const name of names) assert.ok(report.includes(name+' · '));
  assert.match(report,/bridges · plan only · no standing goal · T7 · planned · review plan/);
  assert.doesNotMatch(report,/T8|T9/);
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  assert.match(p.command('start autopilot for all',owner),/suggest files for x3, hub, retro, trading, bridges/);
  p.command('confirm autopilot',owner);
  for(const name of names) {
    const j=state.autopilot.jobs[name];
    assert.equal(pilot.planningAccess(j,false,null,true),names.indexOf(name)<5);
    assert.equal(pilot.planningAccess(j,false,{},true),false);
    assert.equal(pilot.planningAccess(j,false,null,false),false);
    assert.equal(pilot.planningAccess({...j,planAssist:undefined},false,null,true),false);
  }
});
function build(n,days,extra={}) {
  return {id:'T'+n,n,channel:scope.channel,repo:scope.repo,profile:'owner',kind:'plan',status:'done',
    autopilot:'goal',approvedBy:'Autopilot',finished:ago(days),workflow:{checks:['x3']},
    checkResults:[{key:'x3',status:'passed'}],...extra};
}

test('lower pass counts flag a coverage change against the latest verified merge only',()=>{
  const row=(i,passed,skipped,extra)=>build(i,5-i,{checkResults:[{key:'x3',status:'passed',passed,skipped}],...extra});
  const rows=[row(1,24,1,{merged:true}),row(2,27,0),row(3,28,0,{merged:true,channel:'other'}),row(4,22,3)];
  assert.match(analyze(rows,scope).issues.join(' '),/T1 → T4 · 24 → 22 passed, 1 → 3 skipped/);
  rows.push(row(5,25,1));
  assert.doesNotMatch(analyze(rows,scope).issues.join(' '),/coverage/);
});

test('one weakened repair alerts immediately and new expected failures surface even with more passes',()=>{
  const row=(n,expectedFailures)=>build(n,3-n,{merged:true,checkResults:[
    {key:'x3',status:'passed',passed:n,counts:{expectedFailures}}]});
  const rows=[row(1,0),row(2,1)];
  assert.match(analyze(rows,scope).issues.join(' '),/expected failures increased from 0 to 1/);
  rows.push(build(3,0,{checkResults:[{key:'x3',status:'unverified',reason:'test coverage changed',detail:'private'}]}));
  const alerts=analyze(rows,scope).issues.join(' ');
  assert.match(alerts,/T3 repair needs review/);
  assert.doesNotMatch(alerts,/private/);
});

test('new autonomous changes with less test evidence require inspection before review or repair',()=>{
  const {checkCoverage}=require('../project-outcomes');
  const counts={total:10,skipped:0,expectedFailures:0};
  const result={key:'x3',status:'passed',passed:10,skipped:0,counts};
  const head='a'.repeat(40);
  const base=build(1,2,{merged:true,checkedHead:head,mergedHead:head,checkResults:[result]});
  for(const change of [{passed:9},{skipped:1},{counts:undefined},{counts:{...counts,expectedFailures:1}}]){
    const task=build(3,0,{goalReview:true,checkResults:[{...result,...change}]});
    checkCoverage(task,[{...base,channel:'private'},{...base,mergedHead:'different'},{...base,repo:'another'}]);
    assert.equal(task.checkResults[0].status,'passed');
    checkCoverage(task,[base,task]);
    assert.equal(task.checkResults[0].status,'unverified');
    assert.equal(require('../check-diagnostics').canRepair(task.checkResults),false);
    assert.match(analyze([base,task],scope).issues.join(' '),/T3 vs T1 needs review/);
  }
});

test('retries never inflate first pass results',()=>{
  const row=build(1,0,{checkResults:[{key:'x3',status:'passed',retry:'resource busy'}]});
  assert.match(analyze([row],scope).lines.join(' '),/0\/1 passed first try · 1\/1 passed after local retry alone/);
});

test('weekly results separate first passes, verified recoveries and manual retries',()=>{
  const rows=[
    build(1,8,{merged:true}),build(2,7,{repair:{finished:1}}),build(3,1,{merged:true}),
    build(4,1,{repair:{finished:1},review:{result:'concern'}}),build(5,0,{approvedBy:'owner'}),
    build(6,0,{checkResults:[]}),build(7,0,{empty:true}),build(8,0,{status:'failed'})
  ];
  const result=analyze(rows,scope).lines.join('\n');
  assert.match(result,/Last 7d · 1\/5 passed first try · 0\/1 passed after repair · 1 verified and merged/);
  assert.match(result,/Previous 7d · 1\/2 passed first try · 0\/1 passed after repair · 1 passing retest/);
  assert.match(result,/Last checks T8 · unverified/);
});

test('recurrence clears only after that check passes and excludes unrelated work',()=>{
  const failed={checkResults:[{key:'x3',status:'failed',reason:'private message'}]};
  const rows=[build(1,15,failed),build(2,2,failed),build(3,1,{...failed,profile:'x3-staff'}),
    build(4,1,{...failed,channel:'private'}),build(5,1,{...failed,dismissed:true})];
  assert.deepEqual(analyze(rows,scope).issues,[]);
  rows.push(build(6,1,failed),build(7,0,{checkResults:[{key:'patch',status:'passed'}]}));
  assert.match(analyze(rows,scope).issues.join(''),/X3 unit tests.*2 tasks.*T6/);
  const context=require('../project-outcomes').plannerContext(build(9,0),rows,now);
  assert.match(context,/X3 unit tests/);
  assert.doesNotMatch(context,/private message/);
  rows.push(build(8,0));
  assert.deepEqual(analyze(rows,scope).issues,[]);
});

test('overdue reviews respect recent pushes, deferred plans, old records and completed work',()=>{
  const rows=[build(1,3),build(2,5,{pushed:ago(1)}),build(3,7,{merged:true}),build(4,14),
    build(5,6,{status:'planned'}),build(6,4,{status:'interrupted'})];
  const result=analyze(rows,{...scope,waiting:t=>t.id==='T5'});
  assert.deepEqual(result.issues,['2 waiting 3+ days, oldest T6 (4d)']);
});

test('shortlist overlap counts each implementation with a comparable diff once',()=>{
  const suggestions={suggestedFiles:['a.js','b.js']};
  const rows=[build(1,1,{...suggestions,files:['a.js','b.js']}),build(2,0,{...suggestions,files:['c.js']}),build(3,0,suggestions)];
  assert.match(analyze(rows,scope).lines.join(' '),/1\/2 local shortlists included a changed file/);
});

test('owner HQ gets a local report with fixed labels and no task text',()=>{
  const row=build(1,4,{summary:'private summary',request:'private goal'});
  const p=pilot.create({state:{tasks:{T1:row}},projects:{x3:scope.repo},now:()=>now});
  const owner={channel:'hq',user:'1',owner:true};
  const query='How are my projects doing?';
  assert.equal(p.command(query,{...owner,owner:false}),null);
  assert.doesNotMatch(p.command(query,{...owner,channel:'elsewhere'}),/T1/);
  assert.match(p.command(query,owner),/Last checks T1 · passed/);
  assert.doesNotMatch(p.command(query,owner),/private/);
  assert.match(p.command('How is X3 doing?',owner),/1\/1 passed first try/);
  assert.doesNotMatch(p.projectReport('hq',{alerts:true}),/first try/);
});

test('a repeated check category proposes a scoped probe, never a diagnosis from logs',()=>{
  const fail=(n,extra={})=>build(n,5-n,{status:'failed',summary:'sensitive',
    checkResults:[{key:'x3',status:'failed',reason:'runtime error',detail:'sensitive'}],...extra});
  const current=build(9,0);
  const context=rows=>require('../project-outcomes').plannerContext(current,rows,now);
  const rows=[fail(1),fail(2)];
  const report=analyze(rows,scope);
  assert.match(report.lines.join(' '),/Suggested check .*runtime error .*T1, T2.*minimal input/);
  assert.match(context(rows),/fails before the fix and passes after/);
  assert.doesNotMatch(context(rows),/sensitive/);
  for(const patch of [{autopilot:'other'},{channel:'other'},{profile:'staff'},{repo:'other'},
    {id:'T1'},{id:'T9'},{cancelRequested:true},{dismissed:true},{finished:ago(15)},
    {checkResults:[{key:'x3',status:'unverified',reason:'runtime error'}]},
    {checkResults:[{key:'x3',status:'failed',reason:'assertion failed'}]}])
    assert.doesNotMatch(context([rows[0],fail(2,patch)]),/Suggested checks/);
  assert.deepEqual(analyze([...rows,build(3,1)],scope).candidates,[]);
  assert.deepEqual(analyze([...rows,fail(4,{checkResults:[{key:'x3',status:'failed',reason:'sensitive'}]})],scope).candidates,[]);
  assert.equal(context([fail(1,{autopilot:'old'}),fail(2,{autopilot:'old'})]),'');
});

test('duplicate tasks cannot create a streak and contention suggests isolation only',()=>{
  const row=build(1,2,{status:'failed',checkResults:[{key:'x3',status:'failed',reason:'port in use'}]});
  assert.deepEqual(analyze([row,row],scope).failures,[]);
  const second={...row,id:'T2',n:2,finished:ago(1)};
  const report=analyze([row,second],scope);
  assert.match(report.candidates[0],/Leave other servers running/);
  assert.deepEqual(analyze([row,second,build(3,0,{cancelRequested:true})],scope).candidates,report.candidates);
});
