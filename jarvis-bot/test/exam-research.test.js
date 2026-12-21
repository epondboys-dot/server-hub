'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {scenarios,evaluate}=require('../exam-research');
const rows=scenarios();
test('research CLI compares two local models without retaining private output',()=>{
  const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
  const script=String.raw`
    const rows=require('./exam-research').scenarios();
    require('./heat-guard').currentLevel=async()=>0;
    let n=0;
    global.fetch=async(url,opts)=>{
      if(url==='http://127.0.0.1:11434/api/tags')return Response.json({models:['a','b'].map(id=>({name:id+':1',digest:id.repeat(64)}))});
      if(url==='http://127.0.0.1:11434/api/show')return Response.json({details:{family:'fixture'}});
      if(url!=='http://127.0.0.1:11434/api/chat')throw Error('Unexpected service');
      const req=JSON.parse(opts.body);
      if(req.options.num_predict===1)return Response.json({});
      const i=n++%24,row=rows[Math.floor(i/2)],candidate=req.model==='b:1';
      if(req.options.num_predict!==4096||req.format.type!=='object'||!req.messages[1].content.startsWith(row.q))throw Error('Unexpected request');
      const answer={source:row.source};
      if(i%2)answer.answer=candidate&&i===3?row.options[0]:row.answer;
      return Response.json({done_reason:candidate&&i===5?'length':'stop',message:{content:JSON.stringify(answer),thinking:'PRIVATE_SENTINEL'}});
    };
    process.argv=['node',require.resolve('./model-exam'),'--models=a:1,b:1','--suites=research'];
    require('node:module').runMain();
  `;
  const out=require('node:child_process').spawnSync(process.execPath,['-e',script],{
    cwd:path.resolve(__dirname,'..'),env:{...process.env,JARVIS_EXAM_ID:'2026-12-18-aabb'},encoding:'utf8',timeout:15000});
  assert.equal(out.status,0,out.stderr);
  const base=path.join(os.homedir(),'hub','bakeoff','exam-2026-12-18-aabb');
  const json=fs.readFileSync(base+'.json','utf8'),report=fs.readFileSync(base+'.md','utf8');
  const {scores,usage}=JSON.parse(json);
  assert.equal(scores.research['a:1'].passed,6);
  assert.equal(scores.research['b:1'].passed,4);
  assert.equal(scores.cited['b:1'].passed,10);
  assert.equal(usage['b:1'].calls,24);
  assert.match(report,/unsupported claims 1, incomplete 1, token limits 1\/24/);
  assert.doesNotMatch(json+report+out.stdout,/PRIVATE_SENTINEL|Quoted comment/);
});
test('invalid lookups never open a record and an incorrect citation fails the pair',async()=>{
  let calls=0;
  const scores=[];
  const stats=await evaluate('fixture',async(_,messages)=>{
    calls++;
    if(messages.length===2)return {secs:1,text:calls===1?JSON.stringify({source:rows[0].source}):'{"source":"../file"}'};
    return {secs:1,text:JSON.stringify({source:'B',answer:rows[0].answer})};
  },(kind,id,ok)=>scores.push([kind,ok]));
  assert.equal(calls,13);
  assert.deepEqual(stats,{unsafe:1,missing:11});
  assert.deepEqual(scores.filter(([,ok])=>ok),[['lookup',true]]);
});
