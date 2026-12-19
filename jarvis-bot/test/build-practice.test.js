'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const workplace=require('../workplace'),practice=require('../build-practice');
const repo='retro-game-platform';
const task={id:'T12',profile:'owner',repo,kind:'plan',status:'done',doneBy:'codex',request:'Fix the upper limit',
  summary:'paid answer hidden',files:['src/score.js'],workflow:{checks:['unit']},checkResults:[{key:'unit',status:'passed'}],
  base:'a'.repeat(40),mergedHead:'b'.repeat(40),merged:'2026-12-18T03:00:00Z'};
const lesson=t=>workplace.lessons([t]).find(l=>l.job==='build');
test('approved shadow agent replays a hidden historical correction without writing or executing it',async()=>{
  const dir=fs.mkdtempSync(path.join(os.homedir(),'practice-')),file=path.join(dir,'agents.json');
  const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  git('init','-q');
  fs.mkdirSync(path.join(dir,'src'));
  const source=path.join(dir,'src','score.js');
  function commit(line){
    fs.writeFileSync(source,'function valid(n) {\n  '+line+'\n}\n');
    fs.writeFileSync(path.join(dir,'src','render.js'),line.includes('<=')?'new render\nmore changes':'old render');
    git('add','src/score.js','src/render.js');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm','fixture');
    return git('rev-parse','HEAD').trim();
  }
  const base=commit('return n < 10;'),mergedHead=commit('return n <= 10;');
  fs.writeFileSync(source,'uncommitted private change');
  const all=[1,2,3,4].map(n=>lesson({...task,id:'T'+n,base,mergedHead}));
  const calls=[];
  const wp=workplace.create({file,exerciseOf:l=>practice.exercise(l,(r,args)=>git(...args)),
    ask:async q=>{calls.push(q);return '  return n <= 10;\n';},judge:assert.fail});
  await wp.propose(all);
  assert.equal(calls.length,0);
  wp.set('retro-build','shadow');
  await wp.tick(all);
  assert.equal(calls.length,2);
  for(const q of calls){
    assert.match(q.user,/2   return n < 10;/);
    assert.doesNotMatch(JSON.stringify(q),/<=|paid answer|private change|Worked examples/);
  }
  assert.match(wp.text(wp.summary(all,[])),/exact edits 2\/2/);
  assert.equal(wp.summary(all,[]).agents[0].ready,false);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/return n|private change|paid answer/);
  assert.equal(fs.readFileSync(source,'utf8'),'uncommitted private change');
  await wp.audit('retro-build',[],{limit:0});
  assert.equal(wp.load().agents['retro-build'].score.runs,0);
});
test('reject invalid revision pairs and unavailable, sensitive or ambiguous source before model input',()=>{
  for(const extra of [{profile:'founders'},{training:'off'},{repo:'bridges-app'},{repo:'x3-discord-admin-ai'},
    {merged:false},{checkedHead:task.base},{pushedHead:task.base},{base:'HEAD'},{mergedHead:task.base}])
    assert.ok(!lesson({...task,...extra})?.practice);
  const l=lesson(task);
  assert.equal(practice.exercise({...l,project:'hub'},assert.fail),null);
  for(const names of ['tests/a.js','src/auth.js','../app.js','a.js\0b.js','a.test.js','assets/file.png']){
    assert.equal(practice.exercise(l,()=>names),null);
  }
  for(const before of ['[masked]','X3','password=longprivatevalue','-----BEGIN PRIVATE KEY-----','same','']){
    const result=practice.exercise(l,(r,args)=>args[0]==='diff'?(args.includes('-z')?'a.js\0':'diff --git a/a.js b/a.js\n@@ -1 +1 @@') :args[2].startsWith(task.base)?before:'same');
    assert.equal(result,null);
  }
  assert.equal(practice.exercise(l,()=>{throw Error('missing history');}),null);
});
test('alternate edits are scored as differences, never evaluated as code',async()=>{
  const problem={file:'a.js',first:1,last:1,expected:'fixed()',excerpt:'1 broken()'};
  const result=await practice.replay('fix',problem,async()=>'globalThis.untrustedBuildRan = true');
  assert.equal(globalThis.untrustedBuildRan,undefined);
  assert.equal(result.pass,false);
  assert.doesNotMatch(JSON.stringify(result),/untrustedBuildRan/);
  assert.equal((await practice.replay('fix',problem,async()=>'\x60\x60\x60js\nfixed()\n\x60\x60\x60')).pass,true);
});
