'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {assign,analyze,report}=require('../specialists');
const {provision,inventory,guidance}=require('../specialists');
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
test('automatic helpers are scoped, reusable, and cannot overwrite a handmade agent or import log text',()=>{
  const profiles=[],next={...task,id:'T3'};
  const rows=[{...task,id:'T1'},{...task,id:'T2'}];
  const message=assign(next,rows,now);
  const helper=provision(next,profiles);
  assert.equal(helper.name,'auto-hub-port-in-use');
  assert.equal(helper.checks.length,4);
  assert.equal(guidance(next),message);
  assert.equal(provision(next,profiles).name,helper.name);
  assert.equal(profiles.length,1);
  assert.match(inventory(profiles),/hub · auto-hub-port-in-use/);
  assert.doesNotMatch(JSON.stringify(profiles),/sensitive/);
  assert.equal(provision(next,[{repo:task.repo,name:helper.name}]),null);
  for(const patch of [{training:'on'},{repo:'bridges-app'},{profile:'other'},{specialistPattern:{...next.specialistPattern,reason:'malicious'}}]){
    assert.equal(provision({...next,...patch},[]),null);
  }
});
test('same role with different reasons, incomplete runs and unknown checks do not count as recurring failures',()=>{
  for(const pair of [['database busy','port in use'],[null,null],['port in use','port in use']]){
    const key=pair[0]==='port in use'?'unsafe':'hub';
    const rows=pair.map((reason,i)=>({...task,id:'T'+i,status:'failed',workflow:{checks:[key]},
      checkResults:reason?[{key,status:'failed',reason}]:[]}));
    assert.equal(assign({...task},rows,now),'');
  }
});

test('passing a different suite, missing evidence and duplicate results never earn specialist credit',()=>{
  const rows=[{...task,id:'T1'},{...task,id:'T2'}];
  const t={...task,id:'T3'};
  assign(t,rows,now);
  const passed={key:'patch',status:'passed'};
  const done={...t,workflow:{checks:['patch']},checkResults:[passed],doneBy:'codex',
    reviewRequired:true,checkedHead:head,review:{head,goalLine:'a:1',result:'clear',agent:'claude'}};
  rows.push(done,{...t,id:'T4',checkResults:[]},{...t,id:'T5',checkResults:[...t.checkResults,...t.checkResults]});
  const data=analyze(rows,'hq',now);
  const role=data[0].roles.find(r=>r.name==='Fixture engineer');
  assert.deepEqual([role.uses,role.success,role.unmeasured],[0,0,3]);
  assert.match(report(data),/3 unmeasured/);
  assert.deepEqual(role.recent,['T1','T2']);
});

test('two matching assigned failures prompt a new hypothesis until verified recovery',()=>{
  const rows=[1,2].map(n=>({...task,id:'T'+n}));
  for(const id of ['T3','T4']){
    const t={...task,id};
    assert.doesNotMatch(assign(t,rows,now),/different hypothesis/);
    rows.push(t);
  }
  const data=analyze(rows,'hq',now);
  assert.match(report(data),/T3, T4.*different hypothesis/);
  const agent=require('../brain-agents').roster({analysis:data}).agents.find(a=>a.name==='Fixture engineer');
  assert.match(agent.detail.join(' '),/T3, T4.*different hypothesis/);
  assert.match(assign({...task,id:'T5'},rows,now),/different hypothesis/);
  assert.doesNotMatch(assign({...task},[...rows.slice(0,3),{...rows[3],dismissed:true}],now),/different hypothesis/);
  rows.push({...task,id:'T6',checkResults:[{key:'hub',status:'passed'}],doneBy:'codex',
    reviewRequired:true,checkedHead:head,review:{head,goalLine:'a:1',result:'clear',agent:'claude'}});
  assert.equal(assign({...task,id:'T7'},rows,now),'');
});

test('runner investigation is bounded and scoped to recognized failures',()=>{
  for(const reason of ['browser isolation missing','time limit']){
    const rows=[1,2].map(n=>({...task,id:'T'+n,repo:'retro-game-platform',workflow:{checks:['firefox']},
      checkResults:[{key:'firefox',status:'failed',reason,detail:'sensitive'}]}));
    const next={...rows[0],id:'T3'};
    assert.match(assign(next,rows,now),/Runner investigator.*Never reuse/);
    const profile=provision(next,[]);
    assert.ok(profile.name.length<=32);
    assert.doesNotMatch(JSON.stringify(profile),/sensitive/);
  }
});
