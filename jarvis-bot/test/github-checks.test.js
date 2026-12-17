'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspect}=require('../github-checks');
const sha='c'.repeat(40);
const run={head_sha:sha,name:'Hub checks',app:{slug:'github-actions'},status:'completed',conclusion:'success'};
const read=(runs,count=runs.length,slug='org/server-hub')=>inspect(async()=>({total_count:count,check_runs:runs}),slug,sha);

test('only the expected Hub job can satisfy the Hub gate',async()=>{
  const review={...run,app:{slug:'review'},conclusion:'skipped'};
  assert.equal((await read([run,review])).ok,true);
  assert.equal((await read([{...run,name:'pytest'}],1,'org/other')).ok,true);
  for(const runs of [[],[review],[run,run],[{...run,name:'pytest'}],[{...run,head_sha:'b'.repeat(40)}],
    [{...run,conclusion:'neutral'}],[{...run,conclusion:'skipped'}],[run,{...run,name:'extra',conclusion:'failure'}]])
    assert.equal((await read(runs)).ok,false);
});

test('missing and pending checks wait, API faults and truncated lists fail closed',async()=>{
  assert.equal((await read([])).pending,true);
  assert.equal((await read([{...run,status:'queued',conclusion:null}])).pending,true);
  assert.equal((await read([run],101)).ok,false);
  const result=await inspect(async()=>{throw Error('private details');},'org/server-hub',sha);
  assert.equal(result.ok,false);
  assert.doesNotMatch(result.label,/private/);
});
