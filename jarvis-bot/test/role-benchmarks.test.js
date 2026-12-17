'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-roles-'));
process.env.HOME=process.env.USERPROFILE=dir;
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const bench=require('../model-bakeoff'),suite=require('../role-benchmarks');
const vectors=()=>Array.from({length:24},(_,i)=>Array.from({length:12},(_,j)=>Number(i%12===j)));
test('retrieval requires distinct nearest neighbours and complete finite vectors',()=>{
  const v=vectors();
  assert.ok(suite.rank(v).every(r=>r===1));
  assert.ok(suite.rank(v.map(()=>[1])).every(r=>r===12));
  for(const x of [[],[NaN],v[0].map(()=>0),[1]])assert.throws(()=>suite.rank([x,...v.slice(1)]));
});
test('a changed earlier candidate invalidates the entire comparison before publication',async()=>{
  let changed=false;
  const request=async(_,route,body)=>({json:async()=>{
    if(route==='tags')return {models:['one:1','two:1'].map((name,i)=>({name,digest:(changed&&!i?'a':'b').repeat(64)}))};
    if(body.model==='two:1')changed=true;
    return {embeddings:vectors()};
  }});
  const report=await suite.run({cfg:{benchmarkSignal:new AbortController().signal},role:'embeddings',
    incumbent:'one:1',explicit:['two:1'],dir,request,localTag:()=>{},markUse:()=>{}});
  assert.match(report,/discarded/);
  assert.equal(fs.existsSync(path.join(dir,'role-embeddings.json')),false);
});
test('combined checks use only synthetic input, tolerate missing roles and never promote',async t=>{
  const fixtures=suite.prompts('vision');
  const coding=suite.prompts('coding');
  const calls=[];
  let missing=false,changed=false;
  const server=http.createServer(async(req,res)=>{
    let data='';for await (const chunk of req)data+=chunk;
    const body=data?JSON.parse(data):{};
    calls.push(req.url);
    const reply=obj=>res.end(JSON.stringify(obj));
    if(req.url==='/api/tags')return reply({models:['agent:1','embed:1',...missing?[]:['eyes:1']].map((name,i)=>({name,digest:(changed?'a':String(i)).repeat(64)}))});
    if(req.url==='/api/show')return reply({details:{family:'local'}});
    if(req.url==='/api/embed'){
      assert.equal(body.input.length,24);return reply({embeddings:vectors()});
    }
    assert.equal(req.url,'/api/chat');
    assert.equal(body.tools,undefined);
    const c=[...fixtures,...coding].find(p=>JSON.stringify(p.messages)===JSON.stringify(body.messages));
    assert.ok(c);
    if(body.model==='eyes:1'){
      const png=Buffer.from(body.messages[1].images[0],'base64');
      assert.equal(png.readUInt32BE(0),0x89504e47);
      const pixels=require('node:zlib').inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
      assert.equal(pixels.length,(png.readUInt32BE(16)+1)*png.readUInt32BE(20));
    }
    reply({done:true,message:{content:c===fixtures[0]?'482':c===coding[8]?'B':c.answer}});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const cfg={OLLAMA_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_AGENT_MODEL:'agent:1',KB_EMBED_MODEL:'embed:1',OLLAMA_VISION_MODEL:'eyes:1',OLLAMA_FAST_MODEL:'absent:1'};
  const before=JSON.stringify(cfg);
  const run=()=>bench.run(cfg,'suite',[],assert.fail,{dir});
  const report=await run();
  assert.match(report,/7\/8 correct/);assert.match(report,/15\/16 correct · JavaScript 8\/8, Python 7\/8/);assert.match(report,/12\/12 top 3/);
  assert.match(await bench.modelReview(cfg,dir),/7\/8 correct/);
  const file=path.join(dir,'role-coding.json');
  const original=JSON.parse(fs.readFileSync(file,'utf8'));
  for(const change of [{suite:'old'},{rows:[null]},{at:'invalid'},{at:'2099-01-01T00:00:00.000Z'},
    {rows:[{...original.rows[0],misses:[20]}]}]){
    fs.writeFileSync(file,JSON.stringify({...original,...change}));
    assert.match(await bench.modelReview(cfg,dir),/coding · stale screen/);
  }
  fs.writeFileSync(file,'{');
  assert.match(await bench.modelReview(cfg,dir),/coding · stale screen/);
  changed=true;
  assert.match(await bench.modelReview(cfg,dir),/vision · stale screen/);
  missing=true;
  assert.match(await run(),/vision · Missing installed model/);
  assert.equal(JSON.stringify(cfg),before);
  assert.equal(calls.includes('/api/pull'),false);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,'role-vision.json'),'utf8'),/0482|images|messages/);
});
