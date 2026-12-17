'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../local-review');
const reply=content=>async()=>({ok:true,json:async()=>({message:{content}})});
test('local reviewer runs only when allowed, configured and cool, and strips thinking',async()=>{
  const cfg={OLLAMA_MODEL:'qwen4:35b-a3b'};
  assert.equal(await create({cfg,post:reply('<think>hmm</think> CLEAR'),level:async()=>0})('p'),'CLEAR');
  assert.equal(await create({cfg,post:assert.fail,level:async()=>1})('p'),'','warm: skipped');
  assert.equal(await create({cfg,post:assert.fail,level:async()=>{throw Error();}})('p'),'','unknown heat: skipped');
  assert.equal(await create({cfg,allowed:()=>false,post:assert.fail,level:async()=>0})('p'),'');
  assert.equal(await create({cfg:{},post:assert.fail,level:async()=>0})('p'),'');
  assert.equal(await create({cfg,post:async()=>({ok:false}),level:async()=>0})('p'),'');
  let body;
  await create({cfg:{...cfg,OLLAMA_AGENT_MODEL:'agent:1'},post:async(c,b)=>{body=b;return reply('CLEAR')();},level:async()=>0})('the prompt');
  assert.equal(body.model,'agent:1');assert.equal(body.messages[1].content,'the prompt');assert.equal(body.options.num_ctx,16384);
});
test('review eval injects one bug on an added code line and keeps line numbers',()=>{
  const {mutate,score}=require('../review-eval');
  const patch='diff --git a/x.js b/x.js\n--- a/x.js\n+++ b/x.js\n@@ -10,2 +10,3 @@\n keep\n-old\n+// a===b comment\n+if(a===b)go();';
  const m=mutate(patch);
  assert.equal(m.at,'x.js:12');assert.match(m.patch,/\+if\(a!==b\)go\(\);/);assert.match(m.patch,/\+\/\/ a===b comment/);
  assert.equal(mutate(patch.replace(/x\.js/g,'test/x.js')),null);
  assert.deepEqual(score([{kind:'clean',result:'clear'},{kind:'bug',result:'concern',location:'x.js:13',at:'x.js:12'},
    {kind:'bug',result:'manual review required'}]),{reviewed:1,cleanCleared:1,bugsFlagged:1,bugsAtLine:1,guarded:1});
});
