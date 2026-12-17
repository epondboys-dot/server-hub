'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const flow=require('../project-flow');
const diagnostics=require('../check-diagnostics');

test('SQLite and file contention use the same single approved retry with no repair or setup',async()=>{
  for(const [message,reason] of [
    ['sqlite3.OperationalError: database is locked','database busy'],
    ['sqlite3.OperationalError: database table is locked: private','database busy'],
    ['SQLITE_BUSY_SNAPSHOT','database busy'],
    ['SQLITE_LOCKED: private','database busy'],
    ['OSError: [Errno 16] Device or resource busy','resource busy']
  ]){
    const t={repo:'x3-discord-admin-ai',profile:'owner',kind:'plan',autopilot:'goal'};
    t.workflow=flow.propose(t);
    let runs=0;
    await flow.verify(t,async(key,install)=>{
      assert.equal(install,false);
      if(++runs===1)throw Error(message);
      return 'Ran 5 tests in 1s\nOK';
    },()=>{},{retry:true,wait:async()=>{}});
    assert.equal(runs,2);
    assert.equal(t.checkResults[0].retry,reason);
    assert.equal(t.checkResults[0].status,'passed');
    assert.doesNotMatch(JSON.stringify(t),/private/);
  }
});
test('mixed failures block retries and persistent locks cannot authorize edits',async()=>{
  for(const [failure,expected] of [
    ['SQLITE_BUSY ENOSPC','disk full'],['EBUSY EACCES','permission denied'],
    ['EADDRINUSE ETIMEDOUT','time limit'],['SQLITE_LOCKED ENOENT','missing prerequisite'],
    ['SQLITE_BUSY EAI_AGAIN','connection unavailable'],
    ['sqlite3.OperationalError: database is locked\nFAILED (errors=1)','database busy']
  ]){
    const t={repo:'x3-discord-admin-ai',profile:'owner',kind:'plan',autopilot:'goal'};
    t.workflow=flow.propose(t);
    let runs=0;
    await flow.verify(t,async()=>{runs++;throw Error(failure);},()=>{},{retry:true,wait:async()=>{}});
    assert.equal(runs,expected==='database busy'?2:1);
    assert.equal(t.checkResults[0].reason,expected);
    assert.equal(diagnostics.canRepair(t.checkResults),false);
  }
});
test('a retry with fewer tests cannot earn a pass',async()=>{
  const t={repo:'server-hub',profile:'owner',kind:'plan',autopilot:'goal'};
  t.workflow=flow.propose(t);
  let runs=0;
  await flow.verify(t,async()=>{
    if(++runs===1)throw Object.assign(Error('EBUSY'),{testCounts:flow.counts('hub','# tests 4\n# pass 3\n# fail 1')});
    return '# tests 3\n# pass 3';
  },()=>{},{retry:true,wait:async()=>{}});
  assert.match(flow.report(t),/unverified.*tests 4 → 3.*retried after resource busy/);
});
