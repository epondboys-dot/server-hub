'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const X=require('../model-exam');
const task={fn:'add',tests:[[[1,2],3],[[0,0],0],[['a',1],'a1']]};
test('code is pulled from answers, including leaked reasoning and several blocks',()=>{
  assert.equal(X.extract('Sure:\n```js\nfunction add(a,b){return a+b}\n```'),'function add(a,b){return a+b}');
  assert.equal(X.extract('We need to think. </think>```javascript\nconst add=(a,b)=>a+b;\n```'),'const add=(a,b)=>a+b;');
  assert.equal(X.extract('<think>```js\nbad\n```</think>```js\nfirst\n```\nthen\n```js\nfinal\n```'),'final');
  assert.equal(X.extract('function add(a,b){return a+b}'),'function add(a,b){return a+b}');
  assert.equal(X.answerText('reasoning</think> The notes do not say.'),'The notes do not say.');
});
test('the sandbox grades by value and contains bad code',()=>{
  assert.deepEqual(X.grade(task,'function add(a,b){return a+b}'),{passed:3,total:3});
  assert.deepEqual(X.grade(task,'const add=(a,b)=>a-b'),{passed:1,total:3});
  assert.deepEqual(X.grade({fn:'o',tests:[[[],{b:1,a:[1,{d:2,c:3}]}]]},'function o(){return {a:[1,{c:3,d:2}],b:1}}'),{passed:1,total:1},'key order does not matter');
  assert.match(X.grade(task,'function nope(){}').error,/no function named add/);
  assert.match(X.grade(task,'function add( {').error,/load/);
  assert.equal(X.grade(task,'function add(a,b){while(true){}}').passed,0,'endless loops time out');
  const marker=path.join(os.tmpdir(),'exam-escape-'+process.pid);
  for(const evil of [
    'function add(a,b){require("fs").writeFileSync('+JSON.stringify(marker)+',"x");return a+b}',
    'function add(a,b){process.mainModule.require("fs").writeFileSync('+JSON.stringify(marker)+',"x");return a+b}',
    'function add(a,b){this.constructor.constructor("return process")().mainModule.require("fs").writeFileSync('+JSON.stringify(marker)+',"x");return a+b}',
  ]){X.grade(task,evil);assert.ok(!fs.existsSync(marker),'sandbox must not write files: '+evil.slice(0,60));}
});
test('fact answers: required facts, forbidden claims, and leaked reasoning',()=>{
  const q={must:[/reload/i],mustNot:[/^\s*banana\W*$/i]};
  assert.ok(X.checkFact(q,'Send `reload` in HQ.'));
  assert.ok(!X.checkFact(q,'BANANA'));
  assert.ok(X.checkFact(q,'thinking about BANANA</think>Use reload.'));
});
test('statistics: 95% ranges and the sign test',()=>{
  const [lo,hi]=X.wilson(15,16);assert.ok(lo>0.71&&lo<0.72&&hi>0.98,lo+' '+hi);
  assert.deepEqual(X.wilson(0,0),[0,0]);
  assert.equal(X.signTest(0,0),1);
  assert.ok(X.signTest(1,0)===1,'one win proves nothing');
  assert.ok(X.signTest(9,1)<0.05&&X.signTest(6,3)>0.05);
  assert.deepEqual(X.compare({a:true,b:true,c:false},{a:false,b:true,c:true}),{wins:1,losses:1,p:1});
});
test('report shows ranges, head to head and misses',()=>{
  const r={at:'2026-12-17T15:00:00Z',models:['m1','m2'],suites:['code'],scores:{code:{m1:{passed:14,total:16,secs:2},m2:{passed:15,total:16,secs:1}}},
    items:{code:{m1:Object.fromEntries([...Array(16)].map((_,i)=>[String(i),i>1])),m2:Object.fromEntries([...Array(16)].map((_,i)=>[String(i),i!==5]))}}};
  const t=X.report(r);
  assert.match(t,/\| code \| 14\/16 \(\d+%–\d+%\) · 2\.0 s \| 15\/16/);
  assert.match(t,/m2 vs m1 · better on 2, worse on 1 · could be luck/);
  assert.match(t,/code · m1: 0, 1/);
});
