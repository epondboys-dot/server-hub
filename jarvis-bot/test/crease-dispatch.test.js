'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const tasks=require('../tasks');
const flow=require('../project-flow');

test('isolated Mac Crease reaches the real approval handler, checks and independent review without PA',async t=>{
  const home=os.homedir(),repo=path.join(home,'projects','the-crease');
  // A local bare repository with the expected origin suffix. Never allow a network fetch.
  process.env.GIT_ALLOW_PROTOCOL='file';
  const remote=path.join(home,'github.com','epondboys-dot','the-crease').replaceAll('\\','/');
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:'pipe'}).trim();
  fs.mkdirSync(path.join(repo,'tests'),{recursive:true});
  fs.writeFileSync(path.join(repo,'tests','ranking.py'),'# fixture\n');
  git('init','--bare',remote);
  git('init','-b','master');
  git('remote','add','origin',remote);
  git('add','tests');
  git('-c','user.name=Test','-c','user.email=test@localhost','commit','-m','base');
  git('push','origin','master');
  git('switch','-c','unfinished');
  fs.writeFileSync(path.join(repo,'unrelated.txt'),'unchanged');
  for(const file of [path.join(repo,'.venv','bin','python'),path.join(home,'bin','crease-isolated-check')]){
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'fixture',{mode:0o700});
  }
  const calls=[],reports=[];
  tasks._test.hooks.runAuto=async({cwd,write,remote,order})=>{
    assert.ok(!remote);
    calls.push([path.basename(cwd),write]);
    if(!write && calls.length===1)return {agent:'codex',out:'Test synthetic ties.\nREADY FOR LOCAL CHECKS'};
    if(write){
      fs.appendFileSync(path.join(cwd,'tests','ranking.py'),'assert True\n');
      return {agent:'codex',out:'Changed: synthetic tie fixture'};
    }
    assert.deepEqual(order,['claude']);
    return {agent:'claude',out:'CLEAR tests/ranking.py:2 - Adds coverage for a synthetic tie.'};
  };
  const checks=[];
  const verify=flow.verify;
  t.mock.method(flow,'verify',(task,execute,save,policy)=>verify(task,async key=>{
    checks.push(key);
    return key==='creaseTests'?'400 passed, 1 warning in 25.0s':'';
  },save,policy));
  const hq={owner:true,user:'1',channel:'hq'},pilot=tasks.autopilot;
  pilot.command('start autopilot for Crease on the Mac: Add synthetic ranking regressions',hq);
  pilot.command('confirm autopilot',hq);
  await tasks.backgroundWork({},'hq',['1'],msg=>reports.push(msg));
  const task=tasks._test.state().tasks.T1;
  assert.equal(task?.status,'done',JSON.stringify([reports,task?.error]));
  assert.deepEqual(calls,[['crease-planning',false],['T1',true],['T1',false]]);
  assert.deepEqual(checks,['creaseLint','creaseTypes','creaseTests']);
  assert.equal(task.review.result,'clear');
  assert.equal(task.review.head,git('rev-parse','jarvis/T1'));
  assert.equal(git('branch','--show-current'),'unfinished');
  assert.equal(fs.readFileSync(path.join(repo,'unrelated.txt'),'utf8'),'unchanged');
  assert.equal(git('ls-remote','--heads','origin').split('\n').length,1);
  assert.equal(tasks.machineFor('the-crease',{}).id,'pa-pc');
  const job=tasks._test.state().autopilot.jobs.crease;
  assert.match(reports[0],/waiting for merge/);
  assert.equal(job.drafts,false);
});
