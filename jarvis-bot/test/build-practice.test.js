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
const boundary={file:'a.ts',first:1,last:1,expected:'  return n <= 10;',excerpt:'1   return n < 10;'};
test('reminders survive restart, require two different revisions and follow project and withdrawal rules',async()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'lessons-')),'agents.json');
  const all=['b','b','c','d','e'].map((c,i)=>lesson({...task,id:'T'+i,mergedHead:c.repeat(40)}));
  const prompts=[];
  const open=()=>workplace.create({file,exerciseOf:()=>boundary,ask:async q=>{
    prompts.push(q.system);
    return q.system.includes('fractional inputs')?boundary.expected:'return n < 10;';
  }});
  const wp=open();
  await wp.propose(all);
  wp.set('retro-build','shadow');
  await wp.audit('retro-build',all,{limit:3});
  assert.ok(prompts.every(s=>!s.includes('fractional inputs')));
  const restarted=open();
  await restarted.audit('retro-build',all,{limit:1});
  assert.match(prompts.at(-1),/fractional inputs/);
  const view=restarted.summary(all,[]);
  assert.deepEqual(view.agents[0].practice,{misses:2,guardMisses:0,strict:0,models:[{tag:'unattributed',runs:4,passed:1}],assisted:1,assistedPassed:1});
  assert.match(restarted.text(view),/boundary misses on 2 revisions .*with reminder 1\/1/);
  const reduced=all.map(l=>l.id==='T2'?{...l,project:'hub'}:l);
  const filtered=restarted.summary(reduced,[]).agents[0];
  assert.equal(filtered.practice.misses,1);
  assert.equal(filtered.recent.some(r=>r.task==='T2'),false);
  await restarted.audit('retro-build',reduced,{limit:1});
  assert.doesNotMatch(prompts.at(-1),/fractional inputs/);
  assert.equal(restarted.summary([],[]).agents[0].edits.runs,0);
});
test('strict guards preserve types, negation and literal values without running arbitrary code',()=>{
  for(const literal of ['null','true','false',"'ok'",'"with space"',"'hello-world'","''"]){
    for(const op of ['===','!==']){
      const p={...boundary,expected:'return state '+op+' '+literal+';'};
      assert.equal(practice.assess(p,'return '+literal.replaceAll("'",'"')+op+'state;'),'strict');
      assert.equal(practice.assess(p,'return state '+(op==='==='?'!==':'===')+' '+literal+';'),'guardMismatch');
    }
  }
  const p={...boundary,expected:'return enabled === false;'};
  assert.equal(practice.assess(p,'return enabled === "false";'),'guardMismatch');
  for(const candidate of ['return enabled == false;','return other === false;','return enabled === false; run();',
    'return enabled === `false`;','return enabled === get();','return obj.enabled === false;','return enabled === "fa\\lse";'])
    assert.equal(practice.assess(p,candidate),'different');
});
test('repeat guard errors teach only the same model, with attributed first attempts and retries',async()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'guards-')),'agents.json');
  const all=['b','c','d','e'].map((c,i)=>lesson({...task,id:'T'+i,mergedHead:c.repeat(40)}));
  const problem={...boundary,expected:'return ready === true;',excerpt:'1 return ready !== true;'};
  let tag='local:a';
  const wp=workplace.create({file,model:()=>tag,exerciseOf:()=>problem,ask:async q=>
    q.system.includes('Verify strict')||q.user.includes('inequality')?'return true === ready;':'return ready !== true;'});
  await wp.propose(all);
  wp.set('retro-build','shadow');
  await wp.tick(all);
  tag='local:b';
  await wp.audit('retro-build',all,{limit:1});
  tag='local:a';
  await wp.tick(all);
  const a=wp.summary(all,[]).agents[0];
  assert.deepEqual(a.practice.models,[{tag:'local:a',runs:3,passed:1},{tag:'local:b',runs:1,passed:0}]);
  assert.deepEqual(a.pairs,[{tag:'local:a',withOnly:1,withoutOnly:0,both:0,neither:0}]);
  assert.match(wp.text(wp.summary(all,[])),/with reminder only 1, without only 0/);
  assert.deepEqual(wp.summary(all.slice(0,3),[]).agents[0].pairs,[]);
  assert.equal(a.practice.strict,1);
  assert.equal(a.practice.assisted,1);
  assert.equal(a.edits.recovered,2);
  assert.equal(a.edits.passed,0);
  assert.equal(a.score.passed,1);
});
test('numeric comparison checker handles reversed operands and fractional counterexamples',()=>{
  for(const [op,reverse] of [['<','>'],['>','<'],['<=','>='],['>=','<=']]){
    const problem={...boundary,expected:'return n '+op+' 10;'};
    assert.equal(practice.assess(problem,'return 10'+reverse+'n;'),'numeric');
  }
  for(const x of ['return n < 11;','return n < 10;','return n >= 10;'])
    assert.equal(practice.assess(boundary,x),'boundary');
  for(const x of ['return other <= 10;','return n <= 010;','return n <= 10; invoke();','return n <= 10;\n// extra','return n <= 1e1;'])
    assert.equal(practice.assess(boundary,x),'different');
  assert.equal(practice.assess({...boundary,file:'a.cpp'},'return 10 >= n;'),'different');
});
test('one blind retry per audit, with first attempts, equivalents and recoveries counted separately',async()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'retry-')),'agents.json');
  const all=[1,2,3,4].map(n=>lesson({...task,id:'T'+n}));
  const prompts=[],answers=['return n < 10;',boundary.expected,'oops','return 10 >= n;',boundary.expected];
  const wp=workplace.create({file,exerciseOf:()=>boundary,ask:async q=>{prompts.push(q.user);return answers.shift();}});
  await wp.propose(all);
  wp.set('retro-build','shadow');
  const {agent}=await wp.audit('retro-build',all);
  assert.equal(prompts.length,5);
  assert.match(prompts[1],/fractions/);
  assert.doesNotMatch(JSON.stringify(prompts),/<=|oops/);
  assert.deepEqual(agent.score,{runs:4,passed:2});
  assert.deepEqual(agent.edits,{runs:4,passed:1,numeric:1,retries:1,recovered:1});
  assert.match(wp.text(wp.summary(all,[])),/exact edits 1\/4 .*numeric equivalents 1 .*recovered 1\/1 retries/);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/return n|oops/);
  await wp.tick(all);
  assert.equal(prompts.length,5);
  const rerun=await wp.audit('retro-build',all,{limit:1,fresh:false});
  assert.deepEqual(rerun.results.map(([id])=>id),['T1']);
  assert.equal(rerun.results[0][1].retry,'different');
});
test('pause during first answer prevents retry and recording, retry failure preserves original result',async()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'pause-')),'agents.json');
  const all=[1,2,3,4].map(n=>lesson({...task,id:'T'+n}));
  let calls=0;
  const wp=workplace.create({file,exerciseOf:()=>boundary,ask:async()=>{calls++;wp.set('retro-build','paused');return 'wrong';}});
  await wp.propose(all);
  wp.set('retro-build','shadow');
  await wp.tick(all);
  assert.equal(calls,1);
  assert.equal(wp.load().agents['retro-build'].score.runs,0);
  const r=await practice.replay('fix',boundary,async()=>{if(calls++===1)return 'wrong';throw Error('private');},()=>true);
  assert.equal(r.retry,'unavailable');
  assert.equal(r.pass,false);
  assert.doesNotMatch(JSON.stringify(r),/private/);
});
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
  const scoped=practice.exercise(all[0],(r,args)=>git(...args),'src/render.js');
  assert.equal(scoped.file,'src/render.js');
  assert.equal(scoped.wholeFile('new render\nmore changes'),true);
  assert.equal(scoped.wholeFile('new render'),false);
  assert.doesNotMatch(JSON.stringify(scoped),/wholeFile|function valid/);
  const original=practice.exercise(all[0],(r,args)=>git(...args),'src/score.js');
  const retry=await practice.replay('fix',original,async q=>q.user.includes('Your first answer')?original.expected:'return n < 10;',()=>true,false,false,true,true);
  assert.equal(retry.syntax,'passed');
  assert.equal(retry.wholeFile,false);
  let teacherInput;
  const bad=await practice.replay('fix',original,async q=>{
    if(!q.user.includes('fail syntax checking'))return 'return n < (10;';
    assert.match(q.user,/Pair each opener/);
    return original.expected;
  },()=>true,false,false,true,true,{ask:async facts=>{
    teacherInput=facts;return {agent:'claude',hint:'delimiters'};
  }});
  assert.deepEqual(teacherInput,['syntax']);
  assert.equal(bad.syntax,'failed');
  assert.equal(bad.retrySyntax,'passed');
  assert.equal(bad.pass,false);
  assert.equal(bad.retry,'exact');
  assert.equal(bad.teacher.hint,'delimiters');
  assert.doesNotMatch(JSON.stringify(bad),/return n|SyntaxError|\[stdin\]/);
  const marker=path.join(dir,'never-created');
  const inert=await practice.replay('fix',original,async()=>'require("node:fs").writeFileSync('+JSON.stringify(marker)+',"unexpected");',()=>false,false,false,true,true);
  assert.equal(inert.syntax,'passed');
  assert.equal(inert.pass,false);
  assert.equal(fs.existsSync(marker),false);
  assert.equal(await scoped.syntax('const x=1;'),'unavailable');
  assert.equal(retry.retry,'exact');
  const multi=practice.exercise(all[0],(r,args)=>{
    const value=git(...args);
    return args[0]==='cat-file'&&args[2].startsWith(mergedHead)?value+'another change\n':value;
  },'src/score.js');
  assert.equal(multi.wholeFile,undefined);
  assert.doesNotMatch(scoped.excerpt,/return n/);
  assert.equal(practice.exercise(all[0],(r,args)=>git(...args),'src/missing/'),null);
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

test('blind control shares the retry slot and never replaces a failed grade',async()=>{
  for(const answer of [boundary.expected,'']){
    const calls=[];
    const grade=await practice.replay('Fix limit',boundary,async q=>{
      calls.push(q);
      return calls.length===1?'return n < 10;':answer;
    },()=>true,true,false,true);
    assert.equal(calls.length,2);
    assert.equal(calls[0].user,calls[1].user);
    assert.match(calls[0].system,/fractional/);
    assert.doesNotMatch(calls[1].system,/fractional/);
    assert.equal(grade.control,answer?'exact':'unavailable');
    assert.equal(grade.pass,false);
    assert.equal(grade.retry,undefined);
  }
});
