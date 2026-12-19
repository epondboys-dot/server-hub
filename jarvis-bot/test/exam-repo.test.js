'use strict';
require('./isolate-home');
// The real-code grader: planted bugs are kept only when the module's own test catches them; a right fix passes as
// lines or as a diff, a wrong one fails, and the copy is thrown away.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const repo=require('../exam-repo');
test('paired repair round keeps the reference hidden and charges time for one retry only on misses',async()=>{
  const {repairRound}=require('../model-exam');
  const c={file:'mod.js',test:'mod.test.js',from:1,to:1,original:'verified',mutated:'broken',excerpt:'broken',failure:'test failed'};
  for(const [answers,ok,final] of [[['verified'],true,true],[['miss','verified'],false,true],[['miss','wrong'],false,false]]){
    const calls=[];
    const result=await repairRound(c,async(q,schema)=>{
      calls.push(q);
      const answer=answers.shift();
      if(schema)assert.equal(schema.properties.line.maximum,c.to);
      return {text:schema?JSON.stringify({line:1,replacement:answer}):answer,secs:2};
    });
    assert.deepEqual(result,{ok,final,secs:2,total:ok?2:4,...(!ok&&{reason:'replacement'})});
    assert.equal(calls.length,ok?1:2);
    assert.doesNotMatch(calls.join(' '),/verified/);
    if(!ok)assert.match(calls[1],/First attempt missed/);
  }
});
test('retry diagnosis sees only the broken excerpt and enforces one exact replacement in range',()=>{
  const c={file:'example.js',from:2,to:3,mutated:'start\n  bad\nend\n',original:'start\n  correct\nend\n',excerpt:'  bad\nend',failure:'failed'};
  for(const [input,reason] of [['  bad\nend','unchanged'],['missing','length'],['x\ny','scope'],['x\nend','replacement']]){
    const retry=repo.retryPrompt(c,input);
    assert.equal(retry.reason,reason);
    assert.equal(retry.question,repo.retryPrompt({...c,original:'unrelated',line:3},input).question);
    assert.match(retry.question,/2 \|   bad/);
  }
  const good={line:2,replacement:'  correct'};
  assert.equal(repo.gradeRetry(c,JSON.stringify(good)),true);
  for(const extra of [{line:1},{line:4},{line:'2'},{line:2.5},{replacement:'  correct\n'},{file:'elsewhere'},{replacement:'process.exit(0)'}])
    assert.equal(repo.gradeRetry(c,JSON.stringify({...good,...extra})),false);
  assert.equal(repo.gradeRetry(c,'not json'),false);
});
function fake(){
  const src=fs.mkdtempSync(path.join(os.tmpdir(),'fake-bot-'));fs.mkdirSync(path.join(src,'test'));
  fs.writeFileSync(path.join(src,'mod.js'),"'use strict';\nfunction clamp(x,lo,hi){\n  return Math.max(lo,Math.min(hi,x));\n}\nfunction inRange(x,lo,hi){\n  return x >= lo && x <= hi;\n}\nmodule.exports={clamp,inRange};\n");
  fs.writeFileSync(path.join(src,'test','mod.test.js'),"const test=require('node:test'),assert=require('node:assert');const {clamp,inRange}=require('../mod');\ntest('t',()=>{assert.equal(clamp(5,0,3),3);assert.equal(clamp(-1,0,3),0);assert.equal(inRange(3,0,3),true);assert.equal(inRange(4,0,3),false);assert.equal(inRange(-1,0,3),false);});\n");
  return src;
}
test('model replies are data only and cannot change tests or target a second path',()=>{
  const c={file:'mod.js',mutated:'first\nbad\nlast\n',original:'first\ngood\nlast\n',from:2,to:2};
  const patch='--- a/jarvis-bot/mod.js\n+++ b/jarvis-bot/mod.js\n@@ -2 +2 @@\n-bad\n+good';
  const grade=answer=>repo.grade('no checkout needed',c,answer,'diff').ok;
  assert.ok(grade(patch));
  for(const p of [patch.replace('mod.js','other.js'),patch.replace('+2','+3'),patch.replace('-bad','-guess'),
    patch+'\n'+patch,patch.replaceAll('mod.js','test/mod.test.js'),patch.replace('+good','+process.exit(0)')])
    assert.equal(grade(p),false);
  assert.equal(repo.grade('',c,'process.exit(0)','lines').ok,false);
  assert.equal(repo.grade('',c,'good','lines').ok,true);
  const whole={...c,from:1,to:4};
  const embedded="const example=['```text','```'];";
  assert.equal(repo.codeBlock('```js\n'+embedded+'\n```','js'),embedded);
  assert.ok(repo.grade('',{...whole,original:c.original+'\ntail',mutated:c.mutated+'\ntail'},c.original,'lines').ok);
  for(const text of [c.original,c.original.trimEnd(),'```js\n'+c.original+'```'])
    assert.equal(repo.grade('',whole,text,'lines').ok,true);
});
test('trusted module checks use isolated home, temp paths and a minimal environment',()=>{
  const ws=repo.workspace(fake());
  try{
    process.env.JARVIS_EXAM_SENTINEL='must stay outside';
    fs.writeFileSync(path.join(ws.dir,'test','env.test.js'),
      "const assert=require('node:assert/strict'),os=require('node:os');assert.equal(process.env.JARVIS_EXAM_SENTINEL,undefined);assert.equal(os.homedir(),os.tmpdir());assert.equal(process.env.USERPROFILE,os.homedir());");
    assert.equal(repo.runTest(ws,'test/env.test.js').ok,true);
  }finally{delete process.env.JARVIS_EXAM_SENTINEL;fs.rmSync(ws.root,{recursive:true,force:true});}
});
test('cases are planted bugs the module test catches, with the failing output',()=>{
  const src=fake(),cases=repo.buildCases(src,{count:5,perModule:5});
  assert.ok(cases.length>=2,JSON.stringify(cases.map(c=>c.id)));
  for(const c of cases){assert.equal(c.test,'test/mod.test.js');assert.match(c.failure,/not ok|Error/);assert.notEqual(c.mutated,fs.readFileSync(path.join(src,'mod.js'),'utf8'));}
  assert.ok(!fs.readdirSync(os.tmpdir()).some(d=>d.startsWith('exam-repo-')&&fs.existsSync(path.join(os.tmpdir(),d,'jarvis-bot','mod.js'))&&fs.readFileSync(path.join(os.tmpdir(),d,'jarvis-bot','mod.js'),'utf8')===cases[0].mutated),'copies are removed');
});
test('grading: right fix as lines or diff passes, wrong fix and broken diff fail',()=>{
  const src=fake(),c=repo.buildCases(src,{count:1,perModule:1})[0];
  const orig=fs.readFileSync(path.join(src,'mod.js'),'utf8').split('\n');
  const right=orig.slice(c.from-1,c.to).join('\n');
  assert.equal(repo.grade(src,c,'Fixed:\n```js\n'+right+'\n```','lines').ok,true);
  assert.equal(repo.grade(src,c,'```js\n'+c.excerpt+'\n```','lines').ok,false);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'diff-'));fs.writeFileSync(path.join(dir,'m'),c.mutated);fs.writeFileSync(path.join(dir,'o'),orig.join('\n'));
  const d=spawnSync('diff',['-u','--label','a/jarvis-bot/mod.js','--label','b/jarvis-bot/mod.js',path.join(dir,'m'),path.join(dir,'o')],{encoding:'utf8'}).stdout;
  assert.equal(repo.grade(src,c,'```diff\n'+d+'```','diff').ok,true);
  assert.equal(repo.grade(src,c,'```diff\n--- a/jarvis-bot/mod.js\n+++ b/jarvis-bot/mod.js\n@@ -90,1 +90,1 @@\n-nothing here\n+x\n```','diff').ok,false);
  assert.equal(repo.grade(src,c,'no code at all','diff').error,'no diff');
  assert.match(repo.prompt(c,'diff'),/unified diff/);assert.match(repo.prompt(c,'lines'),/corrected lines/);
});
