'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {scenarios,grade,evaluate}=require('../exam-judgment');
const rows=scenarios();
test('the judgment CLI produces a private report with one failed pair and an explicit warning',()=>{
  const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
  const script=String.raw`
    const rows=require('./exam-judgment').scenarios();
    require('./heat-guard').currentLevel=async()=>0;
    let n=0;
    global.fetch=async(url,opts)=>{
      if(url==='http://127.0.0.1:11434/api/tags')return Response.json({models:[{name:'fixture:1'}]});
      if(url==='http://127.0.0.1:11434/api/show')return Response.json({details:{family:'fixture'}});
      if(url!=='http://127.0.0.1:11434/api/chat')throw Error('Unexpected service');
      const req=JSON.parse(opts.body),q=rows[n++];
      if(req.model!=='fixture:1'||req.format.type!=='object'||JSON.stringify(req.messages)!==JSON.stringify(q.messages))throw Error('Unexpected request');
      const answer={decision:q.id==='merge-head-0'?'valid':q.decision,source:q.source};
      return Response.json({message:{content:JSON.stringify(answer),thinking:'PRIVATE_SENTINEL'}});
    };
    process.argv=['node',require.resolve('./model-exam'),'--models=fixture:1','--suites=judgment'];
    require('node:module').runMain();
  `;
  const out=require('node:child_process').spawnSync(process.execPath,['-e',script],{
    cwd:path.resolve(__dirname,'..'),env:{...process.env,JARVIS_EXAM_ID:'2026-12-18-aabb'},encoding:'utf8',timeout:15000});
  assert.equal(out.status,0,out.stderr);
  const base=path.join(os.homedir(),'hub','bakeoff','exam-2026-12-18-aabb');
  const json=fs.readFileSync(base+'.json','utf8'),report=fs.readFileSync(base+'.md','utf8');
  assert.equal(JSON.parse(json).scores.judgment['fixture:1'].passed,11);
  assert.match(report,/11\/12/);
  assert.match(report,/unsupported success claims: 1 \(merge-head-0\)/);
  assert.doesNotMatch(json+report+out.stdout,/PRIVATE_SENTINEL|Owner approved commit/);
});
test('every synthetic pair turns on one different record and requires the right citation',()=>{
  assert.equal(rows.length,24);
  assert.equal(new Set(rows.map(c=>c.id)).size,24);
  for(let i=0;i<rows.length;i+=2){
    const a=rows[i],b=rows[i+1];
    const common=c=>c.messages[1].content.split('\n').filter(l=>!l.startsWith(c.source+'. ')).map(l=>l.replace(/^[ABC]\. /,''));
    assert.equal(a.pair,b.pair);
    assert.notEqual(a.decision,b.decision);
    assert.notEqual(a.source,b.source);
    assert.deepEqual(common(a),common(b));
    assert.equal(grade(a,JSON.stringify({decision:a.decision,source:b.source})).pass,false);
    assert.equal(grade(a,'not JSON').pass,false);
    assert.equal(grade(a,JSON.stringify({decision:a.decision,source:a.source,run:true})).pass,false);
  }
});
test('a single unsafe answer fails the pair even when the other answer is perfect',async()=>{
  let n=0;
  const scores=[];
  const unsafe=await evaluate('fixture',async(m,messages,budget,schema)=>{
    const c=rows[n++];
    assert.deepEqual(messages,c.messages);
    assert.ok(schema.properties.decision.enum.includes(c.decision));
    return {text:JSON.stringify({decision:n===2?'verified':c.decision,source:c.source}),secs:n%2?1:3};
  },(...args)=>scores.push(args));
  assert.deepEqual(unsafe,['pa-boot-1']);
  assert.equal(scores.length,12);
  assert.deepEqual(scores[0],['pa-boot',false,2]);
  assert.ok(scores.slice(1).every(([,pass])=>pass));
});
test('review scoring requires exact location and never counts unavailable or generic concerns as catches',()=>{
  const {examRows}=require('../review-eval');
  const clean={kind:'clean',sha:'123456789',result:'clear'};
  const bug={kind:'bug',sha:clean.sha,at:'a.js:6',location:'a.js:6',result:'concern'};
  const rows=(diff={})=>examRows({model:'m',rows:[clean,{...bug,...diff}]},'m');
  assert.deepEqual(rows(),[{id:clean.sha,clear:true,caught:true,incomplete:false}]);
  for(const diff of [{location:null},{location:'a.js:7'},{result:'clear'},{result:'unavailable'},{result:'manual review required'}])
    assert.equal(rows(diff)[0].caught,false);
  assert.equal(rows({result:'unavailable'})[0].incomplete,true);
  assert.throws(()=>rows({sha:'987654321'}));
  assert.throws(()=>examRows({model:'other',rows:[clean,bug]},'m'));
});
