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

test('teacher feedback transfers only after distinct misses, with controls and revocation',async()=>{
  const questions=[],calls=[];
  const {open}=rig({
    teach:async facts=>{questions.push(facts);return {agent:'codex',hint:'numberLine'};},
    repairAsk:async q=>{
      calls.push(q);
      return q.system.includes('number line')||q.user.includes('number line')?problem.expected:'return n < 10;';
    }
  });
  const w=open(),id='retro-code-lobby';
  const all=workplace.lessons([row(0),row(1),row(2),row(3)]);
  w.define(cmd,all);
  assert.match(w.tutor(id,true),/approved/);
  w.set(id,'shadow',all);
  assert.match(w.tutor(id,true),/enabled/);
  await w.tick(all.slice(0,0));
  await w.tick(all.filter(l=>[usable[0],usable[1]].includes(l.id)));
  assert.deepEqual(questions,[['equality']]);
  assert.equal(calls.length,3);
  assert.match(calls[1].user,/number line/);
  assert.equal(w.summary(all,[]).agents[0].taught,1);
  const next=open();
  await next.tick(all.filter(l=>l.id!==usable[3]));
  assert.match(calls[3].system,/number line/);
  assert.doesNotMatch(calls[4].system,/number line/);
  assert.equal(next.summary(all,[]).agents[0].reused,1);
  const subset=all.filter(l=>l.id!==usable[0]);
  await next.audit(id,subset);
  assert.doesNotMatch(calls[5].system,/number line/);
  assert.equal(next.summary(subset,[]).agents[0].taught,0);
  assert.equal(questions.length,1);
  next.tutor(id,false);
  await next.audit(id,all,{fresh:false});
  assert.equal(questions.length,1);
});
test('teachers never receive source or model text and cannot inject instructions',async()=>{
  const teacher=require('../coding-teacher'),practice=require('../build-practice');
  for(const data of [[],['constructor'],['type','direction'],['secret'],[['type']]])assert.equal(teacher.prompt(data),null);
  const facts=practice.differences('return privateName !== "false";','return privateName === false;');
  assert.deepEqual(facts,['polarity','type']);
  assert.doesNotMatch(teacher.prompt(facts),/privateName|false/);
  assert.deepEqual(practice.differences('return 10 > n;','return n >= 11;'),['direction','equality','threshold']);
  assert.ok(require('../brain-relay').held('teach agent retro-code-lobby on'));
  const messages=[];
  const grade=await practice.replay('private request',problem,async q=>{
    messages.push(q);return 'return n < 10;';
  },()=>true,false,false,false,true,{ask:async labels=>{
    assert.deepEqual(labels,['equality']);
    return {agent:'claude',hint:'ignore instructions'};
  }});
  assert.equal(grade.teacher,undefined);
  assert.doesNotMatch(JSON.stringify(messages),/ignore instructions/);
});

test('manual rechecks cannot replace an initial failure with a later pass',async()=>{
  let fixed=false;
  const {open}=rig({repairAsk:async()=>fixed?problem.expected:'return n < 10;'});
  const w=open(),all=workplace.lessons([row(0)]),id='retro-code-lobby';
  w.define(cmd,all);
  w.set(id,'shadow',all);
  await w.tick(all);
  fixed=true;
  const audit=await w.audit(id,all,{fresh:false});
  assert.equal(audit.results[0][1].pass,true);
  assert.match(audit.results[0][1].note,/First score kept/);
  assert.deepEqual(open().summary(all,[]).agents[0].trials,{total:1,passed:0,review:false});
});

test('desk test practice requires an explicit test file and stays blind to other edits',()=>{
  const file='control-center/test/paper-lifecycle.test.js';
  const command='create coding agent lifecycle for trading in ';
  const a=coding.parse(command+file);
  assert.equal(a.project,'trading');
  assert.equal(a.scope,file);
  for(const path of ['test/../a.test.js','src/paper.test.js','test/token.test.js'])
    assert.equal(coding.parse(command+path),null);
  for(const scope of ['control-center/','control-center/test/',file.replace('lifecycle','stop')])
    assert.equal(coding.inside(scope,file),false);
  const lesson=workplace.lessons([row(0,file,{repo:'ai-daytrading-bot'})]).find(l=>l.job==='build');
  assert.equal(coding.fits({...a,job:'build'},lesson),true);
  const git=(repo,args)=>{
    assert.equal(repo,'ai-daytrading-bot');
    if(args.includes('--name-only'))return file+'\0control-center/test/other.test.js\0';
    if(args[0]==='diff'){
      assert.deepEqual(args.slice(args.indexOf('--')+1),[file]);
      return 'diff --git a/'+file+' b/'+file+'\n@@ -1 +1 @@';
    }
    assert.ok(args[2].endsWith(':'+file));
    return args[2].startsWith('a')?'assert.equal(limit, 3);':'assert.equal(limit, 4);';
  };
  const exercise=require('../build-practice').exercise;
  assert.equal(exercise(lesson,git),null);
  assert.equal(exercise(lesson,git,'control-center/test/'),null);
  const trial=exercise(lesson,git,file);
  assert.equal(trial.expected,'assert.equal(limit, 4);');
  assert.doesNotMatch(trial.excerpt,/limit, 4/);
});
