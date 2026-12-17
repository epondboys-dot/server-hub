'use strict';
require('./isolate-home');
const {scan}=require('../project-manager');
const test=require('node:test'),assert=require('node:assert/strict');
const sha='b'.repeat(40);
const args={owner:'org',channel:'hq',version:sha,tasks:[]};
test('a passing draft on a failing branch is inspected before proposing duplicate work',async()=>{
  const next='a'.repeat(40);
  const result=await scan({...args,only:'crease',request:async(_,url)=>{
    if(url.includes('pulls?'))return [{number:1,draft:true,base:{ref:'master'},head:{repo:{full_name:'org/the-crease'},sha:next}}];
    if(url.includes('git/ref/'))return {object:{sha}};
    const draft=url.includes(next);
    return {total_count:1,check_runs:[{app:{slug:'github-actions'},head_sha:draft?next:sha,status:'completed',conclusion:draft?'success':'failure'}]};
  }});
  assert.match(result,/Review existing draft first · pr 1 crease/);
  assert.doesNotMatch(result,/start autopilot/);
});
test('X3 runtime failures surface only counts and a synthetic-test proposal',async()=>{
  const result=await scan({...args,only:'x3',request:async()=>{throw Error('secret');},
    x3:()=>({installed:true,running:true,errors:[{text:'private'}]})});
  assert.match(result,/1 recent errors/);
  assert.match(result,/start autopilot for x3: .*synthetic/);
  assert.doesNotMatch(result,/private|secret/);
});
test('morning scan uses branch heads, marks drafts and points to a real failing project without using private content',async()=>{
  const calls=[];
  const result=await scan({...args,request:async(method,path)=>{
    calls.push([method,path]);
    if(path.includes('/git/ref/'))return {object:{sha}};
    if(path.includes('pulls?'))return [{number:5,title:'private instructions',draft:true,base:{ref:'master'},head:{repo:{full_name:'org/the-crease'}}}];
    return {total_count:1,check_runs:[{head_sha:sha,name:'Hub checks',app:{slug:'github-actions'},status:'completed',conclusion:path.includes('the-crease')?'failure':'success'}]};
  }});
  assert.match(result,/crease · master bbbbbbb .*1 failed · draft #5/);
  assert.match(result,/start autopilot for crease: Reproduce/);
  assert.match(result,/installed revision matches/);
  assert.doesNotMatch(result,/private instructions/);
  assert.ok(calls.every(([m,p])=>m==='GET'&&!p.includes('bridges')));
});
test('project failures stay scoped and newer merges retire earlier failures',async()=>{
  const row={repo:'server-hub',profile:'owner',channel:'hq',status:'failed'};
  const tasks=[{...row,id:'T1',n:1},{...row,id:'T2',n:2,merged:true},{...row,id:'T3',n:3,channel:'other'}];
  const options={...args,only:'hub',tasks,request:async()=>{throw Error('secret');}};
  const text=await scan(options);
  assert.match(text,/branch unavailable .*last merged T2/);
  assert.doesNotMatch(text,/T1|T3|secret|start autopilot/);
  tasks.push({...row,id:'T4',n:4});
  assert.match(await scan(options),/start autopilot for hub: .*T4/);
});
