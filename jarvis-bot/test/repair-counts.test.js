'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const flow=require('../project-flow');
const diagnostics=require('../check-diagnostics');
const evidence=require('../repair-evidence');

test('conflicting summaries cannot earn a pass or trigger a speculative code repair',()=>{
  for(const [key,output] of [
    ['hub','# tests 3\n# pass 4'],['unit','ℹ tests 4\nℹ pass 3'],
    ['x3','Ran 2 tests in 1s\nOK (errors=2)'],['x3','Ran 2 tests in 1s\nOK\nRan 3 tests in 1s\nOK'],
    ['x3','Ran 2 tests in 1s\nOK (skipped=0, skipped=2)'],['x3','Ran 2 tests in 1s']
  ]){
    const result=flow.testEvidence(key,output);
    assert.equal(result.status,'unverified',output);
    assert.equal(diagnostics.canRepair([result]),false);
    assert.match(diagnostics.advice([result]),/summary/);
  }
  assert.equal(flow.testEvidence('browser','2 failed\n0 failed\n3 passed').status,'failed');
  assert.equal(flow.testEvidence('hub','# tests 4\n# pass 2\n# skipped 1\n# todo 1').passed,2);
});

test('expected failures are never X3 passes',()=>{
  assert.equal(flow.testEvidence('x3','Ran 1 test in 0.01s\n\nOK (expected failures=1)').status,'unverified');
  assert.deepEqual(flow.testEvidence('x3','Ran 4 tests in 0.01s\r\n\r\nOK (skipped=1, expected failures=2)'),
    {status:'passed',passed:1,skipped:1});
});

test('repair retests flag reduced discovery, new skips or expected failures without retaining output',async()=>{
  for(const [repo,key,base,after,ok] of [
    ['x3-discord-admin-ai','x3','Ran 5 tests in 1s\nFAILED (failures=1)','Ran 4 tests in 1s\nOK',false],
    ['x3-discord-admin-ai','x3','Ran 5 tests in 1s\nFAILED (errors=1)','Ran 5 tests in 1s\nOK (expected failures=1)',false],
    ['x3-discord-admin-ai','x3','Ran 5 tests in 1s\nFAILED (failures=1, skipped=1)','Ran 6 tests in 1s\nOK (skipped=1)',true],
    ['server-hub','hub','# tests 10\n# fail 1','ℹ tests 10\nℹ pass 9\nℹ todo 1',false],
    ['server-hub','hub','# tests 10\n# fail 1','# pass 9',false],
    ['retro-game-platform','browser','1 failed\n8 passed','9 passed\n1 skipped',false],
    ['retro-game-platform','browser','1 failed\n8 passed','9 passed',true]
  ]){
    const task={repo,kind:'plan',profile:'owner',request:'Fix it',autopilot:'goal',status:'done'};
    task.workflow=flow.propose(task);
    await flow.verify(task,async k=>{
      if(k===key)throw Object.assign(Error('AssertionError private'),{testCounts:flow.counts(key,base)});
      return '3 passed';
    },()=>{});
    task.repair={before:task.checkResults};
    await flow.verify(task,async k=>k===key?'private\n'+after:'3 passed',()=>{});
    assert.equal(evidence.verified(task),ok,flow.report(task));
    assert.doesNotMatch(JSON.stringify(task),/private/);
    if(!ok){
      assert.match(flow.report(task),/unverified.*test coverage changed.*tests/);
      assert.match(diagnostics.advice(task.checkResults),/discovery/);
      assert.equal(diagnostics.canRepair(task.checkResults),false);
    }
  }
});
