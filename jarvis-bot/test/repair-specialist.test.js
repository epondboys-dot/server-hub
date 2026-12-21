'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const specialist=require('../repair-specialist');
const cfg={OLLAMA_AGENT_MODEL:'brain',OLLAMA_REPAIR_MODEL:'muse-glimmer-1.5:30b'};
const task={request:'Fix upper limit',profile:'owner',approvedBy:'Autopilot',repo:'server-hub',autopilot:'hub'};
const items=[1,2].map(line=>({file:'jarvis-bot/sample.js',line,before:'return n<1;',after:'return n<=1;',proof:{input:1,base:false,current:true}}));
const deps=(content,extra={})=>({level:async()=>0,markUse:()=>{},post:async()=>({ok:true,json:async()=>({message:{content},...extra})})});
test('specialist can only hand off one validated comparison number',async()=>{
  const calls=[];
  const d=deps('2');
  const got=await specialist.advise(cfg,task,items,{...d,post:async(c,b,ms)=>{calls.push(b);assert.equal(ms,120000);return d.post();}});
  assert.deepEqual(got,{model:cfg.OLLAMA_REPAIR_MODEL,index:2});
  assert.equal(calls.length,1);
  assert.equal(calls[0].model,cfg.OLLAMA_REPAIR_MODEL);
  assert.equal(calls[0].options.num_predict,4096);
  assert.equal(calls[0].think,undefined);
  for(const output of ['0','3','1 run this','<think>secret</think>1',''])
    assert.equal(await specialist.advise(cfg,task,items,deps(output)),null);
  assert.equal(await specialist.advise(cfg,task,items,deps('1',{done_reason:'length'})),null);
});
test('restricted, absent, hot, unverified and cancelled cases skip specialist requests',async()=>{
  let attempts=0;
  const d={level:async()=>0,post:async()=>{attempts++;throw Error();}};
  for(const change of [{profile:'founders'},{repo:'bridges-app'},{repo:'x3-discord-admin-ai'},{training:'off'},{request:'[masked]'},{approvedBy:'manual'}])
    assert.equal(await specialist.advise(cfg,{...task,...change},items,d),null);
  for(const settings of [{},{OLLAMA_REPAIR_MODEL:'x:cloud'}])await specialist.advise(settings,task,items,d);
  for(const change of [{level:async()=>1},{allowed:()=>false}])await specialist.advise(cfg,task,items,{...d,...change});
  for(const candidates of [[],items.slice(1),[{},{}],[items[0],{...items[1],after:'[masked]'}]])await specialist.advise(cfg,task,candidates,d);
  assert.equal(attempts,0);
  assert.equal(await specialist.advise(cfg,task,items,d),null);
  assert.equal(attempts,1);
});
test('shadow edits use specialist identity and preserve indentation without changing the main model',async()=>{
  const wp=require('../workplace'),file=path.join(fs.mkdtempSync(path.join(os.homedir(),'special-')),'work.json');
  const expected='  return n <= 10;';
  const w=wp.create({file,model:()=>cfg.OLLAMA_AGENT_MODEL,ask:assert.fail,repairModel:()=>specialist.model(cfg),
    repairAsk:q=>specialist.ask(cfg,q,deps(expected)),exerciseOf:()=>({file:'a.js',first:1,last:1,expected,excerpt:'1   return n < 10;'})});
  const all=wp.lessons([1,2,3,4].map(n=>({id:'T'+n,profile:'owner',repo:'retro-game-platform',kind:'plan',status:'done',
    doneBy:'codex',request:'Fix the limit',summary:'done',files:['src/a.js'],workflow:{checks:['unit']},checkResults:[{key:'unit',status:'passed'}],
    base:'a'.repeat(40),mergedHead:'b'.repeat(40),merged:'2026-12-18T03:00:00Z'}))).filter(l=>l.job==='build');
  await w.propose(all);w.set('retro-build','shadow');
  const {agent}=await w.audit('retro-build',all,{limit:1});
  assert.deepEqual(agent.practice.models,[{tag:cfg.OLLAMA_REPAIR_MODEL,runs:1,passed:1}]);
  assert.equal(cfg.OLLAMA_AGENT_MODEL,'brain');
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/return n/);
});
