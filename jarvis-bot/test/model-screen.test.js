'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'model-screen-'));
process.env.HOME=process.env.USERPROFILE=dir;
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const {cases,score,screen,summary}=require('../model-screen'),bench=require('../model-bakeoff'),watch=require('../model-watch');
const answer=c=>JSON.stringify({...c.expected,task:c.task||'none',then:c.next?[c.next]:[],order_matters:!!c.next});
test('64 synthetic routes exercise all projects and reject extra actions, wrong ordering and task IDs',()=>{
  assert.equal(cases.length,64);
  for(const c of cases){
    assert.equal(score(c,answer(c)),true,c.text);
    assert.equal(score(c,JSON.stringify({...c.expected,then:[{intent:'merge'}]})),false);
    if(c.task)assert.equal(score(c,JSON.stringify({...c.expected,task:'T888'})),false);
    if(c.next)assert.equal(score(c,JSON.stringify({...JSON.parse(answer(c)),order_matters:false})),false);
  }
});
test('idle screen resumes, checks local digests, drops raw outputs and never calls the paid judge',async t=>{
  const data=path.join(dir,'one');
  let digest='a'.repeat(64),calls=0;
  const server=http.createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    if(req.url==='/api/tags')return res.end(JSON.stringify({models:[{name:'test:1',digest}]}));
    if(req.url==='/api/show')return res.end('{"details":{"family":"test"}}');
    assert.equal(req.url,'/api/chat');
    const payload=JSON.parse(body),c=cases[calls++%64];
    assert.equal(payload.messages[1].content,'Current focus project: '+c.focus+'\nNew message: '+c.text);
    assert.equal(payload.tools,undefined);
    res.end(JSON.stringify({done:true,message:{content:answer(c)}}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const cfg={OLLAMA_FAST_MODEL:'test:1',OLLAMA_URL:'http://127.0.0.1:'+server.address().port};
  await bench.idleScreen({...cfg,BAKEOFF_BACKGROUND:'off'},data);
  assert.equal(calls,0);
  await bench.idleScreen(cfg,data);await bench.idleScreen(cfg,data);
  assert.equal(calls,1);
  assert.match(summary(data),/1\/1 passed · partial/);
  assert.match(await bench.run(cfg,'screen',[],()=>assert.fail(),{dir:data}),/64\/64 passed · complete/);
  assert.equal(calls,64);
  await bench.run(cfg,'screen',[],null,{dir:data});
  assert.equal(calls,64);
  digest='b'.repeat(64);
  await bench.run(cfg,'screen',[],null,{dir:data});
  assert.equal(calls,128);
  assert.doesNotMatch(fs.readFileSync(path.join(data,'screen.json'),'utf8'),/New message|intent|T108/);
});
test('new watched tags require installed matching revisions and failures are bounded',async()=>{
  const data=path.join(dir,'two');
  watch.save(data,'watch.json',{catalog:[{model:'try:1',hash:'c'.repeat(12),roles:['fast']}]});
  let calls=0,digest='b'.repeat(64);
  const run=now=>screen({OLLAMA_MODEL:'missing:1'},{now,dir:data,inventory:async()=>[{name:'try:1',digest}],
    signal:new AbortController().signal,infer:async()=>{calls++;throw Error('no support');}});
  await run(1);assert.equal(calls,0);
  digest='c'.repeat(64);
  for(let i=1;i<=5;i++)await run(i*61000);
  assert.equal(calls,3);
  assert.match(summary(data),/stopped/);
});
