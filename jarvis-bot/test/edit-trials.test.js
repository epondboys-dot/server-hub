'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {trial,progress}=require('../edit-trials');
const practice=require('../build-practice');
const p={file:'src/a.js',first:3,last:3,excerpt:'2 doNothing();\n3 return n < 10;',expected:'return n <= 10;'};
test('small trials distinguish a missed fix from a new regression without executing output',()=>{
  const miss=trial(p,'return n < 10;');
  assert.equal(miss.missed,1);
  assert.equal(miss.regressions,0);
  const bad=trial(p,'return n <= 11;');
  assert.equal(bad.missed,0);
  assert.ok(bad.regressions>0);
  assert.equal(trial(p,'return 10 >= n;').regressions,0);
  assert.equal(trial(p,'return n <= 10; globalThis.trialRan=true;').unsupported,true);
  assert.equal(globalThis.trialRan,undefined);
  assert.equal(trial({...p,file:'a.cpp'},p.expected),null);
  assert.equal(trial({...p,last:4},p.expected),null);
  assert.equal(trial({...p,expected:'return n < 10;'},p.expected),null);
});
test('strict trials preserve null, strings and boolean distinctions without storing literals',()=>{
  const problem={...p,excerpt:'3 return x === "false";',expected:'return x === false;'};
  const t=trial(problem,'return x === "false";');
  assert.equal(t.missed,2);
  assert.equal(t.regressions,0);
  assert.equal(trial(problem,'return false === x;').missed,0);
  assert.equal(trial(problem,'return true === y;').unsupported,true);
  assert.doesNotMatch(JSON.stringify(t),/return|===/);
});
test('a coached recovery never replaces the initial comparison trial',async()=>{
  let calls=0;
  const r=await practice.replay('fix',p,async()=>++calls===1?'return n < 10;':p.expected,()=>true,false,false,true,true);
  assert.equal(r.trial.missed,1);
  assert.equal(r.retry,'exact');
  assert.equal(r.pass,false);
});
test('screening excludes assisted results, other models and duplicate votes',()=>{
  const grades=Array.from({length:8},(_,i)=>({trial:trial(p,p.expected),pass:true,model:'m',revision:String(i),how:'edit'}));
  assert.deepEqual(progress(grades,'m'),{total:8,passed:8,review:true});
  for(const patch of [{revision:'1'},{reminded:true},{model:'other'},{pass:false},{how:'error'}])
    assert.equal(progress([{...grades[0],...patch},...grades.slice(1)],'m').review,false);
  assert.equal(progress([...grades,{...grades[0],pass:false}],'m').review,false);
  assert.equal(progress(grades,'other').total,0);
});

test('whole-file evidence counts unassisted first attempts once by model and revision',()=>{
  const grade={model:'m',revision:'a',how:'edit',wholeFile:true};
  const grades=[grade,grade,{...grade,revision:'b',wholeFile:false},{...grade,revision:'c',reminded:true},
    {...grade,revision:'d',model:'other'},{...grade,revision:'e',wholeFile:undefined}];
  assert.deepEqual(require('../edit-trials').files(grades,'m'),{total:2,passed:1});
});

test('coding lab separates syntax recovery from first passes and ignores other models and absent checks',()=>{
  const row={model:'m',how:'edit',syntax:'failed',retrySyntax:'passed'};
  const scores=require('../edit-trials').syntax([row,{...row,syntax:'passed'},{...row,syntax:'unavailable'},
    {...row,model:'other'},{...row,how:'error'}],'m');
  assert.deepEqual(scores,{total:2,passed:1,recovered:1});
});
