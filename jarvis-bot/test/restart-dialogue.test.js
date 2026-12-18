'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-power-'));
process.env.HOME = process.env.USERPROFILE = home;
const tasks = require('../tasks');
const dialogue = require('../restart-dialogue');
const health = require('../health');
test.after(() => fs.rmSync(home, {recursive:true, force:true}));
const ctx = {userId:'owner-id', channel:'home', history:[]};

test('refusal never reaches a router, learned phrase, or project planner', async () => {
  global.fetch = async () => { throw Error('Router must not run'); };
  const replies = [];
  const reply = async s => replies.push(s);
  tasks.savePhrases([{text:'Do not restart pc',route:{intent:'work',project:'hub'}}]);
  for (const text of ['Do not restart pc', "Don't reboot the PA PC", 'cancel restart', 'No, do not restart pc.']) {
    await tasks.handle('restart pa pc', 'owner', {}, reply, ctx);
    assert.equal(await tasks.converse(text,'owner',{},reply,ctx),true);
    await tasks.handle('confirm restart pa pc','owner',{},reply,ctx);
    assert.match(replies.at(-1), /Nothing to confirm/);
  }
  assert.deepEqual(tasks.allTasks(), []);
});

test('bare no declines an offer, including an offer made only by chat', async () => {
  const replies=[];
  assert.equal(await tasks.converse('no','owner',{},async s=>replies.push(s), {...ctx,history:[{role:'assistant',content:'Confirm restart pa pc?'}]}),true);
  assert.match(replies[0], /will not restart/);
  assert.equal(dialogue.refusal('no', [{role:'assistant',content:'Would you like a summary?'}]), false);
  assert.equal(dialogue.refusal('Add a do not restart pc command'),false);
});

test('restart confirmation belongs to the requesting owner and channel', async () => {
  const replies=[], reply=async s=>replies.push(s);
  await tasks.handle('restart pa pc','owner',{},reply,ctx);
  for (const other of [{...ctx,channel:'other'},{...ctx,userId:'other'}]) {
    await tasks.handle('confirm restart pa pc','owner',{},reply,other);
    assert.match(replies.at(-1),/Nothing to confirm/);
  }
  await tasks.converse('no','owner',{},reply,ctx);
});

test('declining a confirmed but queued restart prevents its execution', async () => {
  const gate=Promise.withResolvers(), replies=[], reply=async s=>replies.push(s);
  const busy=tasks.exclusive('test work',reply,()=>gate.promise);
  await tasks.handle('restart pa pc','owner',{},reply,ctx);
  await tasks.handle('confirm restart pa pc','owner',{},reply,ctx);
  await tasks.converse('do not restart pc','owner',{},reply,ctx);
  const idle=new Promise(resolve=>tasks.whenIdle(resolve));
  gate.resolve(); await busy; await idle;
  assert.ok(!replies.some(s=>/PA PC restart:/.test(s)));
  assert.match(replies.join('\n'), /will not restart/);
});

test('original hypothetical gets current facts without creating an approval or plan', async () => {
  const calls=[], replies=[], reply=async s=>replies.push(s);
  tasks._test.hooks.workerOp=async op=>{calls.push(op);return '@@health '+JSON.stringify({desktopUser:'owner',autoLogonEnabled:true,codexRunner:true,sshStartMode:'Auto'});};
  const text="If we restart pa pc for the updates will there be a problem with using anything. I'm not there to sign in but can use terminal or terminus maybe";
  assert.equal(await tasks.converse(text,'owner',{},reply,ctx),true);
  assert.deepEqual(calls,['health']);
  assert.match(replies[0],/do not need to be physically there/);
  assert.doesNotMatch(replies[0],/stuck|confirm restart/i);
  await tasks.handle('confirm restart pa pc','owner',{},reply,ctx);
  assert.match(replies.at(-1),/Nothing to confirm/);
  assert.deepEqual(tasks.allTasks(), []);
  tasks._test.hooks.workerOp=null;
});

test('old workers and failed checks do not become recovery guarantees', async () => {
  assert.match(dialogue.answer(null), /cannot verify/);
  assert.match(dialogue.answer({}), /did not report/);
  assert.match(dialogue.answer({autoLogonEnabled:false}), /disabled/);
  const r=await health._test.paPcReadings({},health._test.T({}),async()=> '@@health '+JSON.stringify({desktopUser:'owner',codexRunner:true}));
  assert.match(r.readings.find(x=>x.key==='pa.codexRunner').value,/not tested/);
  assert.match(r.readings.find(x=>x.key==='pa.autologon').value,/not reported/);
});
