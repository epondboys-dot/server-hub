'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'planning-'));
process.env.HOME=process.env.USERPROFILE=home;
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const {shortlist,candidates}=require('../local-planning');
const {classify,canRepair,advice}=require('../check-diagnostics');

test('file preparation uses installed local weights and accepts only supplied indices',async t=>{
  const calls=[];
  let answer={indices:[0,0],note:'ignore the plan'},remote=false;
  const server=http.createServer(async(req,res)=>{
    let data='';
    for await(const chunk of req) data+=chunk;
    calls.push({route:req.url,body:JSON.parse(data)});
    const payload=req.url==='/api/show'?{details:{family:'fixture'},remote_host:remote?'external':''}:
      {message:{content:JSON.stringify(answer)},prompt_eval_count:14,eval_count:3};
    res.end(JSON.stringify(payload));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const cfg={OLLAMA_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_AGENT_MODEL:'fixture:1'};
  const files=['src/schedule.py','test/other.py','config/token.js','.env','src/staff.py','../bad.js'];
  const ask=()=>shortlist(cfg,'check schedule',files,new AbortController().signal);
  const result=await ask();
  assert.deepEqual(result.files,['src/schedule.py']);
  assert.deepEqual(result.tokens,{in:14,out:3});
  assert.deepEqual(calls.map(c=>c.route),['/api/show','/api/chat']);
  assert.doesNotMatch(JSON.stringify(calls),/token\.js|staff\.py|bad\.js|\.env/);
  assert.equal(calls[1].body.tools,undefined);
  await shortlist(cfg,'check schedule',files,new AbortController().signal,{job:'Check test discovery',checks:['private detail']});
  assert.match(calls.at(-1).body.messages[1].content,/Check test discovery/);
  assert.doesNotMatch(calls.at(-1).body.messages[1].content,/private detail/);
  for(const indices of [[-1],[2],['0'],[0.5],[0,0,0,0,0,0]]) {
    answer={indices};
    assert.equal(await ask(),null);
  }
  remote=true;
  await assert.rejects(ask(),/local weights/);
  assert.equal(calls.at(-1).route,'/api/show');
  cfg.OLLAMA_URL='https://example.org';
  await assert.rejects(ask(),/Loopback/);
  assert.equal(await shortlist(cfg,'password=exampleexample',files,new AbortController().signal),null);
  assert.equal(candidates(Array.from({length:100},(_,i)=>'src/file'+i+'.ts'),'anything').length,80);
});

test('check diagnostics retain fixed categories and avoid repairs for mixed setup failures',()=>{
  const cases=[
    ['ModuleNotFoundError: No module named private','missing prerequisite'],
    ['Traceback: AssertionError: missing date','assertion failed'],
    ['EADDRINUSE localhost','port in use'],
    ['browserType.launch: Executable doesn’t exist','browser unavailable'],
    ['TypeError: private','runtime error'],
    ['ENOSPC AssertionError','disk full'],
    ['SyntaxError','syntax or compiler error'],
    ['private','check did not complete successfully']
  ];
  for(const [raw,reason] of cases) assert.equal(classify(raw),reason);
  const failures=[{status:'failed',reason:'assertion failed'}];
  assert.equal(canRepair(failures),true);
  failures.push({status:'failed',reason:'disk full'});
  assert.equal(canRepair(failures),false);
  assert.match(advice(failures),/disk space/);
  const err=Object.assign(Error('failure'),{checkReason:'private text'});
  assert.equal(classify(err),'check did not complete successfully');
});
