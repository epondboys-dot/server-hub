'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os');
const trials=require('../draft-trials'),workplace=require('../workplace');
const held=id=>require('../model-bakeoff').heldOut({meta:{task:id}});
const ids=Array.from({length:40},(_,i)=>'T'+(i+1));
const model='test:local',sha='a'.repeat(40);
function fixture(extra={}){
  const task={id:ids.find(id=>!held(id)),profile:'owner',repo:'server-hub',kind:'plan',agent:'codex',
    machine:'jarvis',created:'2026-01-01T00:00:00Z',request:'repair queue',plan:'hidden plan',
    plannedOn:'aaaaaaa subject',status:'planned',...extra};
  const agent={job:'plans',project:'hub',status:'shadow',approvedAt:1};
  const input={tasks:[task],agents:{'hub-plans':agent},signal:new AbortController().signal,
    active:()=>true,cfg:{OLLAMA_AGENT_MODEL:model},tree:()=>({sha,files:['queue.js','other.js','secret.js','x3.js']}),
    save:()=>true,ask:async()=>({model,files:['queue.js','other.js']})};
  return {task,agent,input};
}
function finish(task){
  Object.assign(task,{status:'done',base:sha,files:['queue.js','docs.md'],workflow:{checks:['unit']},checkResults:[{key:'unit',status:'passed'}]});
}
test('a prediction is made once, without the plan, and scored against checked changes only',async()=>{
  const {task,input}=fixture();
  let sent;
  const ask=input.ask;
  input.ask=async(...args)=>{sent=JSON.stringify(args);return ask();};
  const score=()=>trials.scores(input.tasks,'hub',model);
  assert.equal(await trials.attempt(input),true);
  assert.doesNotMatch(sent,/hidden plan|secret\.js|x3\.js|subject/);
  assert.doesNotMatch(JSON.stringify(task.blindDraft),/queue|other|hidden/);
  assert.equal(await trials.attempt(input),false);
  assert.equal(score().waiting,1);
  finish(task);
  assert.match(trials.report(score()),/overlap on 1\/1 verified tasks, 1\/2 picks correct, 1\/2 changed files found/);
  for(const patch of [{base:'b'.repeat(40)},{checkResults:[]},{review:{result:'concern'}},
    {training:'off'},{request:'different'},{dismissed:true},{files:Array(60).fill('a')}])
    assert.equal(trials.scores([{...task,...patch}],'hub',model).graded,0);
  assert.equal(trials.scores(input.tasks,'hub','other').graded,0);
  assert.equal(trials.scores(input.tasks,'retro',model).graded,0);
});
test('restricted tasks, changed scope, remote machines and unapproved agents never reach the model',async()=>{
  const {NAME_OF}=require('../project-catalog');
  for(const patch of [{id:ids.find(held)},{status:'working'},{approved:'yesterday'},{machine:'pa'},
    {profile:'founders'},{training:'off'},{request:'[masked]'},{multiProject:true},{autopilot:true},
    {repo:'x3-discord-admin-ai'},{repo:'bridges-test'},{repo:'bridges-app'},{created:'invalid'},
    {files:['answer.js']},{plannedOn:'HEAD'}]){
    const {agent,input}=fixture(patch);
    agent.project=NAME_OF[input.tasks[0].repo];
    input.agents={[agent.project+'-plans']:agent};
    assert.equal(await trials.attempt(input),false,JSON.stringify(patch));
  }
  for(const status of ['proposed','paused','declined']){
    const {agent,input}=fixture();
    agent.status=status;
    assert.equal(await trials.attempt(input),false);
  }
});
test('withdrawn or interrupted drafts never count, malformed results and abstentions stay visible',async()=>{
  for(const interrupt of [x=>x.agent.status='paused',x=>x.task.queued=true,x=>x.input.cfg.OLLAMA_AGENT_MODEL='other',
    x=>x.stop(),x=>x.task.training='off',x=>x.controller.abort()]){
    const x=fixture();
    const controller=new AbortController();
    x.input.signal=controller.signal;
    x.controller=controller;
    let active=true;
    x.input.active=()=>active;
    x.stop=()=>{active=false;};
    x.input.ask=async()=>{interrupt(x);return {model,files:[]};};
    await trials.attempt(x.input);
    assert.equal(x.task.blindDraft,undefined);
  }
  for(const files of [[],['outside.js'],null]){
    const {input}=fixture();
    input.ask=async()=>({model,files});
    await trials.attempt(input);
    const stats=trials.scores(input.tasks,'hub',model);
    assert.equal(stats[files?.length===0?'abstained':'unavailable'],1);
    assert.equal(stats.graded,0);
  }
});
test('a new planning model earns its own grades and loses the old readiness signal',async()=>{
  let tag=model;
  const wp=workplace.create({file:path.join(os.homedir(),'drafts.json'),model:()=>tag,
    ask:async()=>tag===model?'queue.js':'wrong.js',filesOf:()=>['queue.js','wrong.js']});
  const all=ids.slice(0,8).map(id=>({id,job:'plans',project:'hub',input:id,reference:{files:['queue.js']}}));
  await wp.propose(all);
  wp.set('hub-plans','shadow',all);
  await wp.tick(all);await wp.tick(all);
  const report=()=>wp.summary(all,[]).agents[0];
  assert.equal(report().ready,true);
  tag='new:local';
  assert.equal(report().ready,false);
  assert.equal(report().score.runs,0);
  await wp.tick(all);
  assert.deepEqual(report().score,{runs:2,passed:0});
  assert.match(wp.text(wp.summary(all,[])),/new:local/);
});
test('idle practice reads a pinned Git tree, records usage and cancels an in-flight local call',async t=>{
  const fs=require('node:fs'),http=require('node:http'),{execFileSync}=require('node:child_process');
  const tasks=require('../tasks'),dir=path.join(os.homedir(),'projects','server-hub');
  fs.mkdirSync(dir,{recursive:true});
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
  git('init','-b','main');
  fs.writeFileSync(path.join(dir,'queue.js'),'// hidden content');
  git('add','queue.js');
  git('-c','user.name=Test','-c','user.email=test@example.org','commit','-m','base');
  fs.writeFileSync(path.join(dir,'later.js'),'');
  const {task,input}=fixture({plannedOn:git('log','-1','--format=%h %s')});
  const state=tasks._test.state();
  state.tasks[task.id]=task;
  let calls=0,body;
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/api/show')return res.end(JSON.stringify({details:{family:'test'}}));
    calls++;
    body='';
    for await(const chunk of req)body+=chunk;
    if(calls===2){tasks.stopBakeoff();return;}
    res.end(JSON.stringify({message:{content:'{"indices":[0]}'}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const cfg={...input.cfg,OLLAMA_URL:'http://127.0.0.1:'+server.address().port};
  const run=()=>tasks.practiceWhenIdle(cfg,()=>input.agents);
  await run();
  assert.equal(task.blindDraft?.outcome,'draft');
  assert.match(body,/queue.js/);
  assert.doesNotMatch(body,/hidden|later.js/);
  assert.match(fs.readFileSync(tasks.USAGE_FILE,'utf8'),/"kind":"draft"/);
  const second=fixture({plannedOn:task.plannedOn,id:ids.filter(id=>!held(id))[1]}).task;
  state.tasks[second.id]=second;
  await run();
  assert.equal(calls,2);
  assert.equal(second.blindDraft,undefined);
  assert.equal(tasks.busyLabel(),null);
  assert.equal(git('status','--porcelain'),'?? later.js');
});
