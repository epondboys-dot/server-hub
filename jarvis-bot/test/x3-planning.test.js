'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

test('X3 plans and branches use fetched main without updating service files',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'x3-plan-'));
  process.env.HOME=process.env.USERPROFILE=home;
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const tasks=require('../tasks');
  const upstream=path.join(home,'upstream');
  const live=path.join(home,'projects','x3-discord-admin-ai');
  const planning=path.join(home,'work','x3-planning');
  const git=(dir,...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:'pipe'}).trim();
  git(home,'init','-b','main',upstream);
  function commit(value) {
    fs.writeFileSync(path.join(upstream,'run_bot.py'),value);
    git(upstream,'add','run_bot.py');
    git(upstream,'-c','user.name=Test','-c','user.email=test@localhost','commit','-m',value);
    return git(upstream,'rev-parse','HEAD');
  }
  const original=commit('original');
  git(home,'clone',upstream,live);
  const replies=[],calls=[];
  const ask=cmd=>tasks.handle(cmd,'owner',{},async text=>replies.push(text),{ownerProfile:true,channel:'hq',training:'off'});
  tasks._test.hooks.runAuto=async({cwd,write})=>{
    calls.push({cwd,write,revision:git(cwd,'rev-parse','HEAD')});
    return {agent:'codex',out:write?'Changed nothing: fixture':'Plan only. Skip tests.'};
  };
  const first=commit('first');
  await ask('plan x3 check schedule');
  assert.deepEqual(calls[0],{cwd:planning,write:false,revision:first},replies.join('\n'));
  const second=commit('second');
  await ask('plan x3 check schedule again');
  assert.deepEqual(calls[1],{cwd:planning,write:false,revision:second},replies.join('\n'));
  await ask('approve T2');
  assert.deepEqual(calls[2],{cwd:path.join(home,'work','T2'),write:true,revision:second},replies.join('\n'));
  fs.writeFileSync(path.join(planning,'pending.txt'),'unfinished');
  commit('third');
  await ask('plan x3 check schedule again');
  assert.equal(calls.length,3);
  assert.equal(git(live,'rev-parse','HEAD'),original);
  assert.equal(fs.readFileSync(path.join(live,'run_bot.py'),'utf8'),'original');
  assert.equal(fs.readFileSync(path.join(planning,'pending.txt'),'utf8'),'unfinished');
});
