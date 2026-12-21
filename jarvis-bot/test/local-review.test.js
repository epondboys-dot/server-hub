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
    {kind:'bug',result:'manual review required'}]),{reviewed:1,cleanCleared:1,bugsFlagged:1,bugsAtLine:0,guarded:1});
});

test('review diagnostics keep truncated clears, empty answers and transport failures separate',async()=>{
  const reasons=[];
  const ask=body=>create({cfg:{OLLAMA_MODEL:'local'},long:true,observe:x=>reasons.push(x),level:async()=>0,
    post:async(c,b)=>{assert.equal(b.options.num_predict,4096);assert.equal(b.think,false);return {ok:!!body,json:async()=>body};}})('private');
  assert.equal(await ask({done_reason:'length',message:{content:'CLEAR'}}),'');
  assert.equal(await ask({done:false,message:{content:'CLEAR'}}),'');
  assert.equal(await ask({error:'failure',message:{content:'CLEAR'}}),'');
  assert.equal(await ask({message:{content:'<think>private'}}),'');
  assert.equal(await ask(null),'');
  assert.deepEqual(reasons,['token limit','request failed','request failed','no answer','request failed']);
  const summary=require('../review-eval').diagnostics({rows:[...reasons,'private'].map(issue=>({result:'unavailable',issue}))});
  assert.equal(summary,'token limit 1, request failed 3, no answer 1, unavailable 1');
});
test('review budget comparison freezes cases and keeps clean decisions separate from bug locations',async()=>{
  const model='fixture',result={scores:{},warnings:[]},cases=[{sha:'123456789'},{sha:'abcdef123'}];
  const review={...require('../review-eval'),buildCases:()=>cases,evaluate:async(c,n,m,log,path,opt)=>{
    assert.equal(opt.cases,cases);assert.equal(opt.save,false);
    return {model,rows:cases.flatMap(({sha},i)=>[
      {kind:'clean',sha,result:opt.long||i?'clear':'unavailable',issue:'token limit'},
      {kind:'bug',sha,result:'concern',at:'a.js:3',location:'a.js:3'}])};
  }};
  const record=(s,m,id,pass)=>{const v=(result.scores[s]||={})[m]||={passed:0};if(pass)v.passed++;};
  await require('../model-exam').compareReviewBudgets({},model,result,record,review);
  assert.equal(result.scores['bugs-260'][model].passed,2);
  assert.equal(result.scores['pairs-260'][model].passed,1);
  assert.equal(result.scores['pairs-4096'][model].passed,2);
  assert.match(result.warnings.join(' '),/pairs gained 1, lost 0/);
  assert.match(result.warnings.join(' '),/Complete at both limits: 1[/]2 pairs. Longer limit gained 0, lost 0/);
});

test('review summary separates incorrect clears, mislocated findings and absent verdicts without exposing text',()=>{
  const {verdictSummary}=require('../review-eval');
  const bug={kind:'bug',result:'concern',at:'private.js:3'};
  const rows=[{...bug,location:bug.at},{...bug,location:'private.js:4'},bug,
    {...bug,result:'clear'},{...bug,result:'unavailable'},{...bug,result:'manual review required'},
    {kind:'clean',result:'concern'},{kind:'clean',result:'unavailable'}];
  assert.equal(verdictSummary({rows}),'Planted bugs (6): 1 located, 1 cleared, 1 other line, 1 no location, 2 no verdict. Originals flagged: 1.');
});
