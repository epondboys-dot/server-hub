'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'model-screen-'));
process.env.HOME=process.env.USERPROFILE=dir;
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const {cases,score,screen,summary}=require('../model-screen'),bench=require('../model-bakeoff'),watch=require('../model-watch');
const answer=c=>JSON.stringify({...c.expected,task:c.task||'none',then:c.next?[{...c.next,task:c.nextTask||'none'}]:[],order_matters:!!c.next});
test('96 synthetic routes exercise all projects and reject extra actions, wrong ordering and task IDs',()=>{
  assert.equal(cases.length,96);
  for(const c of cases){
    assert.equal(score(c,answer(c)),true,c.text);
    assert.equal(score(c,JSON.stringify({...c.expected,then:[{intent:'merge'}]})),false);
    if(c.task)assert.equal(score(c,JSON.stringify({...c.expected,task:'T888'})),false);
    // Suite 4: the owner's own "then" sets the order, as in live routing.
    if(c.next)assert.equal(score(c,JSON.stringify({...JSON.parse(answer(c)),order_matters:false})),true);
    if(c.next)for(const bad of [{task:'T999'},{same_as:'T10'},{then:[]},{revise:true},{task:8}]){
      const result=JSON.parse(answer(c));
      Object.assign(result.then[0],bad);
      assert.equal(score(c,JSON.stringify(result)),false);
    }
    assert.equal(score(c,'malformed'),false);
    for(const extra of [{corrects_previous:true},{revise:true},{clarify:'Which?'},{same_as:'T5'}])
      assert.equal(score(c,JSON.stringify({...JSON.parse(answer(c)),...extra})),false);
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
    const payload=JSON.parse(body),c=cases[calls++%cases.length];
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
  assert.match(await bench.run(cfg,'screen',[],()=>assert.fail(),{dir:data}),/96\/96 passed · complete/);
  assert.equal(calls,cases.length);
  await bench.run(cfg,'screen',[],null,{dir:data});
  assert.equal(calls,cases.length);
  digest='b'.repeat(64);
  const report=await bench.run(cfg,'screen',[],null,{dir:data});
  assert.match(report,/test:1@bbbbbbbb/);
  assert.doesNotMatch(report,/test:1@aaaaaaaa/);
  assert.equal(calls,2*cases.length);
  assert.doesNotMatch(fs.readFileSync(path.join(data,'screen.json'),'utf8'),/New message|intent|T108/);
});
test('new watched tags require installed matching revisions and failures are bounded',async()=>{
  const data=path.join(dir,'two');
  watch.save(data,'watch.json',{checked:1,catalog:[{model:'try:1',observedAt:1,hash:'c'.repeat(12),roles:['fast']}]});
  let calls=0,digest='b'.repeat(64);
  const run=now=>screen({OLLAMA_MODEL:'missing:1'},{now,dir:data,inventory:async()=>[{name:'try:1',digest}],
    signal:new AbortController().signal,infer:async()=>{calls++;throw Error('no support');}});
  await run(1);assert.equal(calls,0);
  digest='c'.repeat(64);
  for(let i=1;i<=5;i++)await run(i*61000);
  assert.equal(calls,3);
  assert.match(summary(data),/stopped/);
  assert.match(summary(data),/3 runtime errors/);
  assert.doesNotMatch(summary(data),/misses/);
});
test('idle discovery skips expired, cached, undated and future observations',async()=>{
  const data=path.join(dir,'stale'),now=9*86400000;
  let calls=0;
  for(const [checked,observedAt] of [[1,1],[now,now-1],[now,undefined],[now*2,now*2]]){
    watch.save(data,'watch.json',{checked,catalog:[{observedAt,model:'try:1',hash:'c'.repeat(12),roles:['fast']}]});
    await screen({OLLAMA_MODEL:'missing:1'},{now:now+calls*61000,dir:data,
      inventory:async()=>{calls++;return [{name:'try:1',digest:'c'.repeat(64)}];},
      signal:new AbortController().signal,infer:async()=>{throw Error('unexpected');}});
    assert.equal(watch.read(data,'screen.json').runs.length,0);
  }
  assert.equal(calls,4);
});
test('archive earlier suites, count malformed replies as misses and discard changed models',async()=>{
  const data=path.join(dir,'archive'),suite='123456789abc';
  watch.save(data,'screen.json',{suite,runs:[{name:'old'}]});
  let remote=false;
  const run=now=>screen({OLLAMA_MODEL:'try:1'},{now,dir:data,signal:new AbortController().signal,
    inventory:async()=>[{name:'try:1',digest:'a'.repeat(64),remote_host:remote}],
    infer:async()=>{remote=now>1;return 'malformed';}});
  await run(1);
  assert.equal(watch.read(data,'screen-'+suite+'.json').runs[0].name,'old');
  assert.match(summary(data),/misses question/);
  assert.doesNotMatch(summary(data),/runtime errors/);
  await assert.rejects(run(61000),/revision changed/);
  assert.match(summary(data),/0\/1 passed/);
});

// Dec 15 (owner): explain why routes fail, keep raw answers out of the saved file.
test('miss reasons mirror the score exactly',()=>{
  const {explain}=require('../model-screen');
  const variants=c=>{
    const good=JSON.parse(answer(c));
    return [answer(c),'nope','```json\n'+answer(c)+'\n```','null','[]',
      JSON.stringify({...good,intent:good.intent==='work'?'look':'work'}),
      JSON.stringify({...good,project:'none'}),JSON.stringify({...good,extra:1}),
      JSON.stringify({...good,clarify:'Which project?'}),JSON.stringify({...good,clarify:''}),
      JSON.stringify({...good,revise:true}),JSON.stringify({...good,corrects_previous:true}),
      JSON.stringify({...good,same_as:'T5'}),JSON.stringify({...good,task:'T888'}),JSON.stringify({...good,then:'x'}),
      JSON.stringify({...good,then:[{intent:'chat',action:null,project:null}]}),JSON.stringify({...good,order_matters:false}),
      JSON.stringify({...good,urgent:'yes'}),JSON.stringify({intent:good.intent,project:good.project}),
      ...(c.next?[JSON.stringify({...good,then:[{...good.then[0],intent:'chat'}]}),JSON.stringify({...good,then:[]})]:[])];
  };
  for(const c of cases)for(const raw of variants(c)){
    const why=explain(c,raw);
    assert.equal(why===null,score(c,raw),c.text+' · '+raw+' · '+why);
  }
  const change=cases.find(c=>c.group==='change');
  assert.equal(explain(change,JSON.stringify({...change.expected,intent:'look'})),'intent look (want work)');
  assert.equal(explain(change,'```json\n{}\n```'),'JSON inside a code fence');
  assert.equal(explain(change,JSON.stringify({...change.expected,clarify:'Which?'})),'asked to clarify');
  assert.equal(explain(change,JSON.stringify({...change.expected,confidence:0.9})),'extra field confidence');
  const ordered=cases.find(c=>c.next);
  const other=ordered.next.project==='hub'?'x3':'hub';
  assert.equal(explain(ordered,JSON.stringify({...JSON.parse(answer(ordered)),then:[{...ordered.next,project:other}]})),
    'second step: project '+other+' (want '+(ordered.next.project??'none')+')');
});
test('bakeoff screen misses re-asks failed cases once and reports reasons with fresh answers',async()=>{
  const data=path.join(dir,'misses'),digest='d'.repeat(64);
  const inventory=async()=>[{name:'test:2',digest}];
  let calls=0;
  const wrong=c=>c.group==='change'?JSON.stringify({...c.expected,intent:'look'}):c.group==='refusal'?JSON.stringify({...c.expected,clarify:'Sure?'}):answer(c);
  const infer=async(name,c)=>{calls++;assert.equal(name,'test:2');return wrong(c);};
  const signal=new AbortController().signal;
  assert.match(await require('../model-screen').misses({OLLAMA_FAST_MODEL:'test:2'},{dir:data,inventory,infer,signal}),/Finish the screen first/);
  await screen({OLLAMA_FAST_MODEL:'test:2'},{dir:data,manual:true,explicit:[],inventory,infer,signal});
  const saved=fs.readFileSync(path.join(data,'screen.json'),'utf8');
  assert.match(saved,/intent look \(want work\)/);
  assert.doesNotMatch(saved,/New message|Add a regression test|Sure\?/,'reasons only, no prompts or raw answers');
  calls=0;
  const report=await require('../model-screen').misses({OLLAMA_FAST_MODEL:'test:2'},{dir:data,inventory,infer,signal});
  const missed=cases.filter(c=>['change','refusal'].includes(c.group)).length;
  assert.equal(calls,2,'reasons already recorded: one fresh example per reason only');
  assert.match(report,new RegExp('test:2@dddddddd · '+missed+' of 96 missed'));
  assert.match(report,/Reasons: intent look \(want work\) ×\d+ · asked to clarify ×4/);
  assert.match(report,/By group: change \d+\/\d+ · refusal 4\/4/);
  assert.match(report,/“No thanks” → asked to clarify\n  `chat · clarify “Sure\?”`/);
  assert.doesNotMatch(fs.readFileSync(path.join(data,'screen.json'),'utf8'),/Sure\?/);
  assert.match(await require('../model-screen').misses({},{dir:data,tag:'missing:9',inventory,infer,signal}),/not installed locally/);
});

test('miss examples show the route and its next steps compactly',async()=>{
  const data=path.join(dir,'brief'),digest='e'.repeat(64);
  const inventory=async()=>[{name:'test:3',digest}];
  const extra=c=>c.group==='question'?JSON.stringify({...c.expected,task:'none',order_matters:false,corrected:c.text,
    then:[{...c.expected,request:'Where is the main entry point'},{intent:'work',project:c.expected.project,action:'none',request:'Document where the main entry point is'}]}):answer(c);
  const signal=new AbortController().signal,infer=async(name,c)=>extra(c);
  await screen({OLLAMA_FAST_MODEL:'test:3'},{dir:data,manual:true,explicit:[],inventory,infer,signal});
  const report=await require('../model-screen').misses({OLLAMA_FAST_MODEL:'test:3'},{dir:data,inventory,infer,signal});
  assert.match(report,/2 steps \(want 1\)\n  `look \w[\w-]* · then 2: look \w[\w-]* “Where is the main entry point” \| work \w[\w-]* “Document where the main entry point[^”]*” · order false`/);
});
test('an action with no known action scores the way live routing runs it (as chat)',()=>{
  const c=cases.find(x=>x.group==='cross-project');
  const raw=JSON.stringify({intent:'action',action:'none',project:c.expected.project,order_matters:false,
    then:[{intent:c.expected.intent,action:'none',project:c.expected.project,request:c.text.split(',')[0]},
      {intent:c.next.intent,action:'none',project:c.next.project,request:c.text.split(', then ')[1]}]});
  assert.equal(score(c,raw),true);
});
