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
test('ranges cover both endpoints, fractions, flipped operands and outside intervals',()=>{
  const range={...p,expected:'return n >= 10 && n < 11;'};
  assert.equal(practice.assess(range,'return 11 > n && 10 <= n;'),'numeric');
  assert.equal(practice.assess(range,'return n >= 10 || n < 11;'),'boundary');
  assert.deepEqual(practice.differences('return n > 10 && n < 11;',range.expected),['equality']);
  assert.deepEqual(practice.differences('return n >= 10 || n < 11;',range.expected),['join']);
  assert.match(require('../coding-teacher').prompt(['join']),/both conditions/);
  const inside='return n > 10 && n < 11;';
  const empty='return n > 11 && n < 10;';
  assert.equal(practice.witness(inside,empty).input,10.5);
  assert.equal(practice.assess({...p,expected:inside},empty),'boundary');
  assert.equal(practice.assess({...p,expected:'return n < 1 || n > 3;'},'return 3 < n || 1 > n;'),'numeric');
  for(const bad of ['n < 2 && m > 1','n < 2 && n > 0 || n < 4','n < 2 && run()','n < 2 && n > 01','n < 2 && n > 1; run()'])
    assert.equal(practice.assess(range,'return '+bad+';'),'different');
});
test('rechecks catch a new regression far from the original thresholds and count only verified retries',async()=>{
  const problem={...p,excerpt:'3 return n > 10 && n < 20;',expected:'return n >= 10 && n < 20;'};
  const retry=async answer=>{
    const replies=['return n > 10 && n < 20;',answer];
    const r=await practice.replay('fix',problem,async()=>replies.shift(),()=>true,false,false,false,true);
    assert.equal(r.pass,false);
    assert.equal(r.trial.missed,1);
    return {...r,model:'m'};
  };
  const good=await retry('return 20 > n && 10 <= n;');
  const bad=await retry('return n >= 10 && n < 21;');
  assert.equal(good.retryTrial.regressions,0);
  assert.ok(bad.retryTrial.regressions>0);
  const far=trial({...p,expected:'return n <= 10;'},'return n <= 10 || n > 800;');
  assert.ok(far.regressions>0);
  assert.deepEqual(require('../edit-trials').recoveries([good,bad,{...good,model:'other'},
    {...good,retryTrial:undefined},{...good,retry:'different'}],'m'),{total:3,passed:1});
});
test('candidate-only string literals count as regressions without recording the value',()=>{
  const result=trial({...p,excerpt:'3 return x === "old";',expected:'return x === "new";'},'return x === "unexpected";');
  assert.equal(result.regressions,1);
  assert.doesNotMatch(JSON.stringify(result),/unexpected/);
});
test('range grades agree with an independent truth table across 5184 pairs',()=>{
  const rules=[];
  for(const lo of [0,1,2])for(const hi of [0,1,2])
    for(const left of [false,true])for(const right of [false,true])for(const both of [false,true]){
      const source='return n >'+(left?'=':'')+lo+(both?' && ':' || ')+'n <'+(right?'=':'')+hi+';';
      const check=x=>{
        const a=x>lo||(left&&x===lo),b=x<hi||(right&&x===hi);
        return both?a&&b:a||b;
      };
      rules.push({source,check});
    }
  for(const a of rules)for(const b of rules){
    const equal=[-1,0,0.5,1,1.5,2,3].every(x=>a.check(x)===b.check(x));
    const grade=practice.assess({...p,expected:a.source},b.source);
    assert.equal(['numeric','exact'].includes(grade),equal);
    const diff=practice.witness(a.source,b.source);
    if(equal)assert.equal(diff,null);
    else assert.notEqual(a.check(diff.input),b.check(diff.input));
  }
});
