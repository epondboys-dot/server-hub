'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const evidence=require('../repair-evidence');
const {analyze}=require('../project-outcomes');
const {plannerContext}=require('../project-outcomes');
const head='a'.repeat(40),tree='b'.repeat(40),beforeHead='c'.repeat(40),beforeTree='d'.repeat(40);
const fail={key:'x3',status:'failed',reason:'assertion failed'};
const current={id:'T8',autopilot:'job',channel:'hq',profile:'owner',kind:'plan',repo:'x3-discord-admin-ai',checkResults:[fail]};
const prior={...current,id:'T1',n:1,merged:true,mergedHead:head,approvedBy:'Autopilot',status:'done',
  checkedHead:head,checkedTree:tree,workflow:{checks:['x3']},checkResults:[{key:'x3',status:'passed',passed:4}],
  repair:{finished:1,beforeHead,beforeTree,before:[fail]},finished:new Date().toISOString(),
  summary:'private',files:['private'],review:{head,result:'clear',note:'private'}};

test('repair suggestion metrics require a current reviewed merge and count each revision only once',()=>{
  const row={...prior,repo:'server-hub',workflow:{checks:['hub']},checkResults:[{key:'hub',status:'passed'}],
    repair:{...prior.repair,before:[{...fail,key:'hub'}],overlap:{before:beforeHead,after:head,ranked:true,baseline:false,specialist:true,first:false}}};
  const scope={channel:'hq',repo:row.repo};
  const text=analyze([row,{...row,id:'T2'}],scope).lines.join(' ');
  assert.match(text,/ranked 1\/1 vs original order 0\/1/);
  assert.ok(text.includes('specialist pick 1/1 vs first suggestion 0/1'));
  assert.doesNotMatch(text,/private/);
  for(const change of [{training:'off'},{dismissed:true},{merged:false},{mergedHead:beforeHead},{review:null},
    {repair:{...row.repair,overlap:{...row.repair.overlap,before:head}}}])
    assert.doesNotMatch(analyze([{...row,...change}],scope).lines.join(' '),/line overlap/);
});
test('only two newest matching same-goal Git ranges are exposed',()=>{
  const rows=[1,2,3].map(n=>({...prior,n,id:'T'+n}));
  const result=evidence.references(current,rows);
  assert.match(result,new RegExp('T3 '+beforeHead+'\\.\\.'+head+'\\nT2'));
  assert.doesNotMatch(result,/T1|private/);
  for(const training of [false,'never','off']){
    assert.equal(evidence.references({...current,training},rows),'');
    assert.equal(evidence.references(current,[{...prior,training}]),'');
  }
  for(const patch of [{repo:'other'},{channel:'other'},{autopilot:'different'},{profile:'staff'},
    {approvedBy:'owner'},{kind:'look'},{dismissed:true},{merged:false},{id:'T1 private'},
    {workflow:{checks:['hub']}},{checkedTree:beforeTree},{checkedHead:beforeHead},{mergedHead:beforeHead},
    {review:{head,result:'concern'}},{review:{head:beforeHead,result:'clear'}},{review:null},
    {repair:{...prior.repair,beforeHead:'private'}},{repair:{...prior.repair,before:[{...fail,reason:'runtime error'}]}}]){
    assert.equal(evidence.references(current,[{...prior,...patch}]),'',JSON.stringify(patch));
  }
});

test('retests without code changes and different merges cannot earn repair credit',()=>{
  const report=patch=>analyze([{...prior,...patch}],current).lines.join('\n');
  assert.match(report({}),/1\/1 passed after repair/);
  assert.match(report({checkedTree:beforeTree}),/0\/1 passed after repair/);
  assert.match(report({mergedHead:beforeHead}),/differs from tested revision/);
  assert.match(report({mergedHead:null}),/merged revision unconfirmed/);
  assert.match(report({mergedHead:beforeHead}),/0 verified and merged/);
});

test('repeated reviewed and merged repairs guide the same goal without creating a blocker',()=>{
  const rows=[prior,{...prior,n:2,id:'T2'}];
  const report=analyze(rows,current);
  assert.deepEqual(report.issues,[]);
  assert.match(report.lines.join(' '),/Prevention · X3 unit tests · assertion failed · 2 tasks passed after repair/);
  assert.match(plannerContext(current,rows),/T1, T2.*boundary cases/);
  assert.match(report.candidates[0],/neighboring valid input/);
  assert.doesNotMatch(plannerContext(current,rows),/private/);
  assert.equal(plannerContext({...current,autopilot:'new'},rows),'');
  for(const patch of [{id:'T1'},{merged:false},{mergedHead:beforeHead},{checkedTree:beforeTree},
    {review:{result:'concern'}},{channel:'elsewhere'},{repo:'elsewhere'},{profile:'x3-staff'},
    {cancelRequested:true},{dismissed:true},{approvedBy:'owner'},{autopilot:'different'},
    {finished:new Date(Date.now()-15*86400000).toISOString()},
    {repair:{...prior.repair,before:[{...fail,reason:'runtime error'}]}}]){
    assert.equal(plannerContext(current,[prior,{...rows[1],...patch}]),'',JSON.stringify(patch));
  }
});

test('repeated contention is local to a check and clears after a clean pass',()=>{
  const retry=n=>({...prior,id:'T'+n,n,repair:null,checkResults:[{key:'x3',status:'passed',retry:'database busy'}]});
  const rows=[retry(1),retry(2)];
  assert.match(plannerContext(current,rows),/2 tasks passed after retry.*isolate test databases/);
  rows.push({...retry(3),workflow:{checks:['patch']},checkResults:[{key:'patch',status:'passed'}]});
  assert.match(plannerContext(current,rows),/database busy/);
  rows.push({...retry(4),checkResults:[{key:'x3',status:'passed'}]},retry(5));
  assert.equal(plannerContext(current,rows),'');
  assert.equal(plannerContext(current,[1,2].map(n=>({...retry(n),checkResults:[{key:'x3',status:'passed',retry:'private'}]}))),'');
});
