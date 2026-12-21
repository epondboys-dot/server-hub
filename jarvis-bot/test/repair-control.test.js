'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const control=require('../repair-control'),specialist=require('../repair-specialist');
const ctx={author:'owner',owner:true,home:'hq',channel:'hq',guild:true};
const tag='muse-glimmer-1.5:30b',cmd='use local repair '+tag;
function setup(){
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'role-')),'state.json');
  const cfg={OLLAMA_AGENT_MODEL:'brain',OLLAMA_REPAIR_MODEL:'original:1'};
  const state={now:1,digest:'a'.repeat(64),busy:false};
  const open=()=>control.create({cfg,file,now:()=>state.now,busy:()=>state.busy,verify:async()=>state.digest});
  return {file,cfg,state,open};
}
test('only typed owner HQ messages can confirm a fresh, unchanged installed revision',async()=>{
  const {cfg,state,open,file}=setup(),role=open();
  for(const changes of [{brain:true},{attachments:1},{owner:false},{guild:false},{channel:'other'}])
    assert.equal(await role.run(cmd,{...ctx,...changes}),null);
  assert.ok(require('../brain-relay').held(cmd));
  assert.match(await role.run('use local repair bot:cloud',ctx),/installed model/);
  const confirm='confirm '+cmd;
  assert.match(await role.run(cmd,ctx),/aaaaaaaaaaaa/);
  assert.match(await role.run(confirm,{...ctx,author:'other'}),/No matching/);
  await role.run(cmd,ctx);state.now+=300001;
  assert.match(await role.run(confirm,ctx),/No matching/);
  await role.run(cmd,ctx);state.digest='b'.repeat(64);
  assert.match(await role.run(confirm,ctx),/changed/);
  await role.run(cmd,ctx);state.busy=true;
  assert.match(await role.run(confirm,ctx),/Busy/);
  assert.equal(fs.existsSync(file),false);
  assert.equal(cfg.OLLAMA_REPAIR_MODEL,'original:1');
  state.busy=false;
  await role.run(confirm,ctx);
  assert.equal(cfg.OLLAMA_REPAIR_MODEL,tag);
  assert.equal(cfg.OLLAMA_AGENT_MODEL,'brain');
  cfg.OLLAMA_REPAIR_MODEL='';
  const reloaded=open();
  assert.equal(cfg.OLLAMA_REPAIR_MODEL,tag);
  assert.equal(cfg.repairDigest,state.digest);
  assert.match(await reloaded.run('use local repair status',ctx),/Installed locally/);
  state.digest='c'.repeat(64);
  assert.match(await reloaded.run('use local repair status',ctx),/paused/);
  const off='use local repair off';
  await reloaded.run(off,ctx);await reloaded.run('confirm '+off,ctx);
  cfg.OLLAMA_REPAIR_MODEL='original:1';open();
  assert.equal(cfg.OLLAMA_REPAIR_MODEL,'');
});
test('a changed installed revision stops repair input before the chat request',async()=>{
  const {cfg,state,open}=setup(),role=open();
  await role.run(cmd,ctx);await role.run('confirm '+cmd,ctx);
  await assert.rejects(specialist.ask(cfg,{user:'data'},{level:async()=>0,inspect:async()=>'c'.repeat(64),post:assert.fail}),/changed/);
  assert.equal(cfg.repairDigest,state.digest);
});
test('preview verifies the local tag and rejects remote or ambiguous listings',async t=>{
  const digest='a'.repeat(64),cfg={OLLAMA_URL:'http://127.0.0.1:11434'};
  const models=[{name:tag,digest}];
  t.mock.method(global,'fetch',async(url,opt)=>{
    assert.equal(opt.redirect,'error');
    return {ok:true,json:async()=>url.endsWith('/show')?{details:{family:'test'}}:{models}};
  });
  assert.equal(await control.inspect(cfg,tag),digest);
  models[0].remote_model='remote';await assert.rejects(control.inspect(cfg,tag));
  delete models[0].remote_model;models.push(models[0]);await assert.rejects(control.inspect(cfg,tag));
  await assert.rejects(control.inspect({OLLAMA_URL:'https://example.org'},tag));
});
