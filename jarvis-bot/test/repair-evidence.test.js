'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const evidence=require('../repair-evidence');
const {analyze}=require('../project-outcomes');
const head='a'.repeat(40),tree='b'.repeat(40),beforeHead='c'.repeat(40),beforeTree='d'.repeat(40);
const fail={key:'x3',status:'failed',reason:'assertion failed'};
const current={id:'T8',autopilot:'job',channel:'hq',profile:'owner',kind:'plan',repo:'x3-discord-admin-ai',checkResults:[fail]};
const prior={...current,id:'T1',n:1,merged:true,mergedHead:head,approvedBy:'Autopilot',status:'done',
  checkedHead:head,checkedTree:tree,workflow:{checks:['x3']},checkResults:[{key:'x3',status:'passed',passed:4}],
  repair:{finished:1,beforeHead,beforeTree,before:[fail]},finished:new Date().toISOString(),
  summary:'private',files:['private'],review:{head,result:'clear',note:'private'}};

test('only two newest matching same-goal Git ranges are exposed',()=>{
  const rows=[1,2,3].map(n=>({...prior,n,id:'T'+n}));
  const result=evidence.references(current,rows);
  assert.match(result,new RegExp('T3 '+beforeHead+'\\.\\.'+head+'\\nT2'));
  assert.doesNotMatch(result,/T1|private/);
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
