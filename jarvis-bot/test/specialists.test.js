'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assign,analyze,report}=require('../specialists');
const now=Date.now(),head='a'.repeat(40);
const task={repo:'server-hub',profile:'owner',channel:'hq',kind:'plan',training:'off',goalReview:true,
  autopilot:'one',approvedBy:'Autopilot',workflow:{checks:['hub']},finished:new Date(now-100).toISOString(),
  status:'done',checkResults:[{key:'hub',status:'failed',reason:'port in use',detail:'sensitive'}]};
test('repeated scoped failures assign a bounded role and a verified pass retires it',()=>{
  const rows=[{...task,id:'T1'},{...task,id:'T2',autopilot:'two'}];
  const next={...task,id:'T3',autopilot:'three'};
  assert.match(assign(next,rows,now),/Fixture engineer/);
  assert.doesNotMatch(JSON.stringify(analyze(rows,'hq',now)),/sensitive/);
  rows.push({...next,finished:new Date(now).toISOString(),checkResults:[{key:'hub',status:'passed'}],doneBy:'codex',
    reviewRequired:true,checkedHead:head,review:{head,goalLine:'a:1',result:'clear',agent:'claude'}});
  assert.equal(assign({...task},rows,now),'');
  assert.match(report(analyze(rows,'hq',now)),/verified 1\/3.*\nFixture engineer .*verified after assignment 1\/1/);
});
test('cross-channel, stale, duplicate and unrelated evidence cannot create an assignment',()=>{
  const first={...task,id:'T1'};
  for(const patch of [{id:'T1'},{channel:'other'},{repo:'x3-discord-admin-ai'},{profile:'bridges-founders'},
    {dismissed:true},{finished:new Date(now-15*86400000).toISOString()},{workflow:{checks:['unit']},checkResults:[]}]){
    assert.equal(assign({...task},[first,{...task,id:'T2',...patch}],now),'');
  }
  assert.equal(assign({...task,training:'on'},[first,{...task,id:'T2'}],now),'');
});
