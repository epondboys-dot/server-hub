'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'brain-queue-'));
process.env.HOME=process.env.USERPROFILE=home;
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const noSpawn=test.mock.method(require('node:child_process'),'spawn',()=>assert.fail('unexpected worker'));
const tasks=require('../tasks');
noSpawn.mock.restore();
const reply=async()=>{};
test('idle practice isolates failing stages, backs off, and respects a stop between stages',async t=>{
  const bench=require('../model-bakeoff'),calls=[];
  const logs=t.mock.method(console,'error',()=>{});
  t.mock.method(bench,'practice',async()=>{calls.push('plan');throw Error('private');});
  t.mock.method(bench,'practiceRoutes',async()=>{calls.push('routes');});
  t.mock.method(bench,'idleScreen',async()=>{calls.push('screen');});
  await tasks.practiceWhenIdle({BAKEOFF_BACKGROUND:'off'});
  await tasks.practiceWhenIdle({});
  await tasks.practiceWhenIdle({});
  assert.deepEqual(calls,['plan','routes','screen','routes','screen']);
  assert.equal(logs.mock.callCount(),1);
  assert.doesNotMatch(logs.mock.calls[0].arguments.join(' '),/private/);
  bench.practiceRoutes.mock.mockImplementation(async()=>{calls.push('stop');tasks.stopBakeoff();});
  await tasks.practiceWhenIdle({});
  assert.equal(calls.at(-1),'stop');
  assert.equal(tasks.busyLabel(),null);
});
const handle=(cmd,ctx={})=>tasks.handle(cmd,'owner',{},reply,{channel:'hq',ownerProfile:true,...ctx});
test('clear queue releases knowledge, restart, planning and approval reservations',async()=>{
  const gate=Promise.withResolvers();
  const active=tasks.exclusive('fixture',reply,()=>gate.promise);
  const learn=require('../discord-work').learningCommand(tasks.exclusive,assert.fail);
  const origin={};
  const task=tasks._test.state().tasks.T77={id:'T77',status:'planned',repo:'server-hub'};
  try{
    await handle('approve T77');
    await handle('cancel T77');
    assert.equal(task.queued,false);
    await handle('approve T77');
    await handle('plan sixes check the queue',{origin});
    await learn({},reply);
    await handle('restart pa pc');
    await handle('confirm restart pa pc');
    assert.equal(origin.waiting,1);
    assert.equal(learn.isQueued(),true);
    assert.equal(task.queued,true);
    assert.match(tasks.busyLabel(),/4 waiting/);
    await handle('clear queue');
    assert.equal(task.queued,false);
    assert.equal(origin.waiting,0);
    assert.equal(learn.isQueued(),false);
    assert.equal(tasks.busyLabel(),'fixture');
    const replies=[];
    await tasks.handle('restart pa pc','owner',{},async m=>replies.push(m),{ownerProfile:true,channel:'hq'});
    assert.match(replies.join(' '),/confirm restart/i);
  }finally{await handle('clear queue');gate.resolve();await active;}
  assert.equal(noSpawn.mock.callCount(),0);
});
test('cancelling a queued retry keeps the existing Git worktree and partial files',async()=>{
  const src=path.join(home,'projects','server-hub'),wt=path.join(home,'work','T78');
  fs.mkdirSync(src,{recursive:true});
  const git=(...args)=>execFileSync('git',args,{cwd:src,stdio:'pipe'});
  git('init','-b','main');
  git('-c','user.name=Test','-c','user.email=test@example.org','commit','--allow-empty','-m','base');
  git('worktree','add','-b','jarvis/T78',wt);
  const partial=path.join(wt,'partial.txt');
  fs.writeFileSync(partial,'unfinished');
  tasks._test.state().tasks.T78={id:'T78',status:'failed',repo:'server-hub',plan:'test'};
  const gate=Promise.withResolvers(),active=tasks.exclusive('fixture',reply,()=>gate.promise);
  try{
    await handle('retry T78');
    assert.match(tasks.busyLabel(),/1 waiting/);
    await handle('clear queue');
    assert.equal(fs.readFileSync(partial,'utf8'),'unfinished');
  }finally{await handle('clear queue');gate.resolve();await active;}
});
