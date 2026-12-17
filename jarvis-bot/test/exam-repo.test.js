'use strict';
require('./isolate-home');
// The real-code grader: planted bugs are kept only when the module's own test catches them; a right fix passes as
// lines or as a diff, a wrong one fails, and the copy is thrown away.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const repo=require('../exam-repo');
function fake(){
  const src=fs.mkdtempSync(path.join(os.tmpdir(),'fake-bot-'));fs.mkdirSync(path.join(src,'test'));
  fs.writeFileSync(path.join(src,'mod.js'),"'use strict';\nfunction clamp(x,lo,hi){\n  return Math.max(lo,Math.min(hi,x));\n}\nfunction inRange(x,lo,hi){\n  return x >= lo && x <= hi;\n}\nmodule.exports={clamp,inRange};\n");
  fs.writeFileSync(path.join(src,'test','mod.test.js'),"const test=require('node:test'),assert=require('node:assert');const {clamp,inRange}=require('../mod');\ntest('t',()=>{assert.equal(clamp(5,0,3),3);assert.equal(clamp(-1,0,3),0);assert.equal(inRange(3,0,3),true);assert.equal(inRange(4,0,3),false);assert.equal(inRange(-1,0,3),false);});\n");
  return src;
}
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
