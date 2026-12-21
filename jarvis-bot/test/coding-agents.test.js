'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const coding=require('../coding-agents'),workplace=require('../workplace');
const cmd='make me a coding agent lobby for retro in src/lobby/';
const reserved=id=>require('../model-bakeoff').heldOut({meta:{task:id}});
const ids=Array.from({length:40},(_,i)=>'T'+i);
const usable=ids.filter(id=>!reserved(id));
const row=(n,file='src/lobby/a.js',extra={})=>({id:usable[n],repo:'retro-game-platform',profile:'owner',
  kind:'plan',status:'done',doneBy:n%2?'claude':'codex',request:'Repair the score limit',summary:'Hidden correction',
  files:[file],workflow:{checks:['unit']},checkResults:[{key:'unit',status:'passed'}],
  base:'a'.repeat(40),mergedHead:(n+1).toString(16).padStart(40,'b'),merged:'2026-12-18T03:00:00Z',...extra});
const problem={file:'src/lobby/a.js',excerpt:'1 return n < 10;',expected:'return n <= 10;',first:1,last:1};
function rig(extra={}){
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'coach-')),'agents.json'),calls=[];
  const open=()=>workplace.create({file,ask:assert.fail,repairModel:()=>'specialist',
    repairAsk:async q=>{calls.push(q);return problem.expected;},
    exerciseOf:l=>({...problem,file:l.reference.files[0]}),...extra});
  return {open,calls,file};
}
test('owner creation is literal, project-bound and held on the dashboard',()=>{
  assert.deepEqual(coding.parse(cmd),{project:'retro',scope:'src/lobby/',id:'retro-code-lobby'});
  assert.ok(require('../brain-relay').held(cmd));
  for(const bad of ['../','src/../','/etc/','src/secret.js','a.js && reboot','src/*','src/lobby','src/.env'])
    assert.equal(coding.parse(cmd.replace('src/lobby/',bad)),null);
  for(const p of ['x3','gym','bridges','bridges-test','unknown'])assert.equal(coding.parse(cmd.replace('retro',p)),null);
  assert.equal(coding.inside('src/lobby/','src/lobby2/a.js'),false);
  assert.equal(coding.inside('src/lobby/','src/lobby/../a.js'),false);
});
test('approved specialists share a budget, select the most specific agent and keep separate grades',async()=>{
  const {open,calls,file}=rig(),w=open();
  const all=workplace.lessons([row(0),row(1,'src/lobby/b.js'),row(2,'src/b.js'),row(3,'src/c.js')]).filter(l=>l.job==='build');
  await w.propose(all);
  assert.match(w.define(cmd,all),/2 eligible/);
  assert.match(w.define(cmd,all),/already exists/);
  assert.match(w.define(cmd.replace('agent lobby','agent other'),all),/already has/);
  w.define('create coding agent score for retro in src/lobby/a.js',all);
  await w.tick(all);
  assert.equal(calls.length,0);
  for(const id of ['retro-build','retro-code-lobby','retro-code-score'])w.set(id,'shadow',all);
  const next=open();
  await next.tick(all);
  assert.equal(calls.length,2);
  const a=next.load().agents;
  assert.deepEqual(Object.keys(a['retro-code-score'].graded),[usable[0]]);
  assert.deepEqual(Object.keys(a['retro-code-lobby'].graded),[usable[1]]);
  assert.equal(a['retro-build'].score.runs,0);
  await next.tick(all);
  assert.equal(calls.length,4);
  assert.equal(a['retro-build'].score.runs,2);
  assert.equal(next.summary([],[]).agents.every(x=>x.score.runs===0&&!x.ready),true);
  assert.doesNotMatch(JSON.stringify(calls),/Hidden correction|<=/);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/Hidden correction|return n/);
});
test('unavailable or paused specialists yield to broader practice without taking credit',async()=>{
  const {open,calls}=rig({exerciseOf:(l,scope)=>scope==='src/lobby/a.js'?null:problem});
  const w=open(),all=workplace.lessons([row(0),row(1),row(2),row(3)]);
  w.define(cmd,all);
  w.define('create coding agent score for retro in src/lobby/a.js',all);
  for(const id of ['retro-code-lobby','retro-code-score'])w.set(id,'shadow',all);
  await w.tick(all);
  assert.equal(calls.length,2);
  assert.equal(w.load().agents['retro-code-score'].score.runs,0);
  w.set('retro-code-score','paused');
  await w.tick(all);
  assert.equal(calls.length,4);
  assert.equal(w.load().agents['retro-code-lobby'].score.passed,4);
});
test('custom agents can wait for lessons and never see private, opted out, failed or held out work',async()=>{
  const {open,calls}=rig(),w=open();
  w.define(cmd,[]);
  assert.equal(w.set('retro-code-lobby','shadow',[]).status,'shadow');
  const all=workplace.lessons([{training:'off'},{id:ids.find(reserved)},{profile:'founders'},{merged:false},
    {repo:'server-hub'},{request:'[masked]'},{status:'failed'}].map((x,i)=>row(i,undefined,x)));
  await w.tick(all);
  assert.equal(calls.length,0);
});

test('verified edits coach a retry without revealing code, boosting first scores or adding calls',async()=>{
  const prompts=[];
  const {open,file}=rig({repairAsk:async q=>{
    prompts.push(q.user);
    return q.user.includes('For input 10,')?problem.expected:'return n < 10;';
  }});
  const all=workplace.lessons([row(0),row(1,'src/other.js')]);
  const w=open();
  w.define(cmd,all);
  w.define('create coding agent other for retro in src/',all);
  for(const id of ['retro-code-lobby','retro-code-other'])w.set(id,'shadow',all);
  await w.tick(all);
  assert.equal(prompts.length,3);
  assert.match(prompts[1],/For input 10, your comparison returns false but the verified behavior is true/);
  assert.doesNotMatch(prompts.join(' '),/<=|Hidden correction/);
  const sum=open().summary(all,[]),a=sum.agents.find(x=>x.id==='retro-code-lobby');
  assert.deepEqual(a.score,{runs:1,passed:0});
  assert.deepEqual(a.coached,{runs:1,recovered:1});
  assert.equal(a.ready,false);
  assert.match(w.text(sum),/recovered with counterexample 1\/1/);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/For input 10|return n/);
});
test('strict coaching uses only fixed probes and never echoes arbitrary output',async()=>{
  const {replay}=require('../build-practice');
  for(const answer of ['return ok !== true;','return ok === sentinel();']){
    const prompts=[];
    await replay('fix',{...problem,expected:'return ok === true;'},async q=>{
      prompts.push(q.user);
      return answer;
    },()=>true,false,false,false,true);
    assert.equal(prompts[1].includes('For input true,'),answer.includes('!=='));
    assert.doesNotMatch(prompts.join(' '),/sentinel|return ok/);
  }
});
