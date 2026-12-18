'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os');
const {create,assessment}=require('../pa-recovery');
const sent=1000000000,minute=60000;
const ok={rebootPending:false,autoLogonEnabled:true,sshStartMode:"Auto",bootTimeMs:sent+minute,desktopUser:'private',sshState:'Running',codexRunner:true,
  codexRunnerState:'Ready',claudeVersion:'2.1.351',codexVersion:'0.178.0'};

test('restart needs a new boot and waits for the desktop and tools',()=>{
  for(const bootTimeMs of [undefined,sent-1,sent+5000,sent+21*minute]){
    assert.equal(assessment(sent,sent+2*minute,{...ok,bootTimeMs}),null);
    assert.match(assessment(sent,sent+20*minute,{...ok,bootTimeMs}),/unverified/);
  }
  for(const issue of [{desktopUser:''},{codexVersion:'HUNG'},{claudeVersion:'missing'},
    {sshState:'Stopped'},{sshStartMode:'Manual'},{autoLogonEnabled:false},{codexRunnerState:undefined},{rebootPending:null},{codexRunnerState:'Disabled'},{rebootPending:true}]){
    assert.equal(assessment(sent,sent+2*minute,{...ok,...issue}),null);
    assert.match(assessment(sent,sent+20*minute,{...ok,...issue}),/attention/);
  }
});
test('follow-up survives bot updates, retries delivery and stops after success',async()=>{
  const file=path.join(os.homedir(),'recovery-test.json');
  let now=sent,n=0;
  create(file,()=>now).start();
  const watcher=create(file,()=>now);
  const reports=[],tick=()=>watcher.tick(async()=>{n++;return ok;},async m=>{
    if(n===1)throw Error('offline');
    reports.push(m);
  });
  await tick();
  assert.equal(n,0);
  now+=2*minute;
  await assert.rejects(Promise.all([tick(),tick()]),/offline/);
  now+=2*minute;
  await tick();
  now+=2*minute;
  await tick();
  assert.equal(n,2);
  assert.equal(reports.length,1);
  assert.match(reports[0],/reboot verified/);
  assert.doesNotMatch(reports[0],/private/);
});
test('newer dispatch supersedes an in-flight check and timeouts never retry a reboot',async()=>{
  let now=sent;
  const watcher=create(path.join(os.homedir(),'recovery-next.json'),()=>now);
  watcher.start();
  now+=2*minute;
  await watcher.tick(async()=>{watcher.start();return ok;},assert.fail);
  now+=20*minute;
  await watcher.tick(async()=>{throw Error('private');},m=>assert.match(m,/Worker unreachable/));
  now+=2*minute;
  await watcher.tick(assert.fail,assert.fail);
});
