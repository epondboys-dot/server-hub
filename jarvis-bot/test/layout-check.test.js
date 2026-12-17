'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {asset,evidence}=require('../layout-check');
const flow=require('../project-flow');
const {canRepair}=require('../check-diagnostics');
const origin='http://127.0.0.1:5173';

test('offline layout runner serves only local built assets',t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'layout-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.writeFileSync(path.join(root,'index.html'),'fixture');
  fs.writeFileSync(path.join(root,'secret.txt'),'private');
  fs.mkdirSync(path.join(root,'assets'));
  fs.writeFileSync(path.join(root,'assets','a.js'),'ok');
  assert.equal(asset(root,origin+'/').body.toString(),'fixture');
  assert.equal(asset(root,origin+'/assets/a.js').contentType,'text/javascript');
  for(const url of ['https://example.org/','http://127.0.0.1:3000/',origin+'/secret.txt',origin+'/assets%2fa.js'])
    assert.equal(asset(root,url),null);
  fs.linkSync(path.join(root,'secret.txt'),path.join(root,'linked.js'));
  assert.equal(asset(root,origin+'/linked.js'),null);
});

test('layout evidence needs both widths and passes only fixed categories',()=>{
  assert.equal(evidence('["passed","passed"]').passed,2);
  for(const raw of ['1 passed','[]','["passed"]','["passed","private"]','["loading","passed"]'])
    assert.equal(evidence(raw).status,'unverified');
  const row=evidence('["passed","catalog overflow"]');
  assert.equal(row.detail,'phone catalog overflow');
  assert.equal(canRepair([row]),true);
  assert.equal(canRepair([evidence('["loading","passed"]')]),false);
});

test('layout follows approval and a failed build never tests a stale page',async()=>{
  const task={profile:'owner',kind:'plan',repo:'retro-game-platform',request:'check the layout',layoutCheck:true};
  task.workflow=flow.propose(task);
  assert.ok(task.workflow.checks.includes('layout'));
  for(const patch of [{layoutCheck:false},{request:'skip phone'},{request:'no browsers'}])
    assert.equal(flow.propose({...task,...patch}).checks.includes('layout'),false);
  const calls=[];
  await flow.verify(task,async key=>{
    calls.push(key);
    if(key==='build')throw Error('SyntaxError');
    return '3 passed';
  },()=>{});
  assert.ok(!calls.includes('layout'));
  assert.match(flow.report(task),/build required/);
  assert.equal(canRepair(task.checkResults),true);
});
