'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const home = fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-bakeoff-'));
process.env.HOME = process.env.USERPROFILE = home;
const bench = require('../model-bakeoff');
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const fixture = (i, extra={}) => ({
  meta:{kind:'route',key:'phrase:case '+i,verdict:'owner taught',...extra},
  messages:[{role:'system',content:'Route this.'},{role:'user',content:'case '+i},
    {role:'assistant',content:'{"intent":"look","project":"hub","action":null}'}]
});

test('private data, masked examples and disabled profiles stay out of comparisons',()=>{
  for (const meta of [{profile:'bridges'},{repo:'x3-bot'},{training:'off'},{profile:'founder'},{training:false}])
    assert.equal(bench.eligible(fixture(1,meta)), false);
  const secret=fixture(1);
  secret.messages[1].content='token=abcdefghijklmnopqrstuvwxyz';
  assert.equal(bench.eligible(secret),false);
  assert.equal(bench.heldOut(fixture(1,{task:'T5',kind:'plan'})),bench.heldOut(fixture(2,{task:'T5',kind:'do'})));
});

test('installed candidates run on identical held-out prompts, stream metrics and leave roles alone',async t=>{
  const names=['baseline:1','candidate:2'];
  const prompts=[];
  let candidateAnswer='{"project":"hub","action":"none","intent":"look","request":"case","then":[]}';
  const server=http.createServer(async(req,res)=>{
    res.setHeader('content-type','application/json');
    if(req.url==='/api/show') return res.end('{"details":{"family":"qwen"}}');
    if(req.url==='/api/tags') return res.end(JSON.stringify({models:names.map(name=>({name,size:2e9}))}));
    if(req.url==='/api/ps') return res.end(JSON.stringify({models:names.map(name=>({name,size_vram:20e9}))}));
    if(req.url==='/api/version') return res.end('{"version":"stand-in"}');
    let data='';
    for await(const chunk of req) data+=chunk;
    const j=JSON.parse(data);
    if(!j.stream) return res.end('{"message":{"content":"OK"}}');
    prompts.push(j);
    const answer=j.model==='candidate:2'?candidateAnswer:'{"intent":"chat","project":null,"action":null}';
    res.write(JSON.stringify({message:{content:answer}})+'\n');
    res.end('{"done":true,"eval_count":8,"eval_duration":1000000000}\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const cfg={OLLAMA_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_MODEL:names[0]};
  const rows=Array.from({length:80},(_,i)=>fixture(i));
  const file=path.join(home,'examples.jsonl');
  fs.writeFileSync(file,rows.map(e=>JSON.stringify(e)).join('\n'));
  const dir=path.join(home,'reports');
  const report=await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(report,/Recommendation: candidate:2/);
  assert.match(report,/expected.*intent.*look.*actual.*chat/);
  assert.ok(prompts.every(p => p.messages[0].content === require('../router-prompt').systemPrompt()));
  assert.ok(prompts.every(p => p.messages[0].content.includes('machine_health:')));
  assert.ok(prompts.every(p => p.messages[0].content.includes('daily_summary:')));
  assert.ok(prompts.every(p => !p.messages[1].content.includes('Phrases the owner has taught')));
  assert.match(report,/8\.0 .*20\.0 GB/);
  const expected=rows.filter(bench.heldOut).length;
  assert.equal(prompts.length,2*expected);
  assert.deepEqual(prompts.slice(0,expected).map(p=>p.messages),prompts.slice(expected).map(p=>p.messages));
  assert.ok(prompts.every(p=>p.messages.every(m=>m.role!=='assistant')));
  assert.equal(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8').trim(),report);
  assert.match(await bench.inventory(cfg),/baseline:1 .*fast, agent/);
  const health=await bench.health(cfg);
  assert.equal(health.find(r=>r.key==='jarvis.modelMemory').level,'warn');
  // Dec 3: each job names its model; installed models are listed (not only what's loaded in memory).
  for (const role of ['agent','fast']) { const r=health.find(x=>x.key==='jarvis.role.'+role); assert.equal(r.level,'ok'); assert.match(r.value,/: answering$/); assert.ok(r.value.length>': answering'.length); }
  assert.ok(health.find(r=>r.key==='jarvis.modelsInstalled').value.includes('GB'));
  assert.match(await bench.run(cfg,'fast',['missing'],null,{file,dir}),/missing/);
  await assert.rejects(bench.inventory({OLLAMA_URL:'http://example.invalid'}),/Loopback/);
  candidateAnswer='{"intent":"look","project":"trading","action":null}';
  const wrong = await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(wrong,/No decisive recommendation/);
  assert.match(wrong,/actual.*trading/);
  candidateAnswer='token=abcdefghijklmnopqrstuvwxyz @everyone';
  const malformed = await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(malformed,/invalidRoute/);
  assert.match(malformed,/No decisive recommendation/);
  assert.match(malformed,/masked/);
  assert.doesNotMatch(malformed,/abcdefghijklmnopqrstuvwxyz|@everyone/);
  candidateAnswer='{"project":"hub","action":null,"intent":"look"}';
  const task={id:'T12',profile:'owner',created:new Date().toISOString(),approved:true,agent:'claude',repo:'server-hub',request:'Plan this',plan:'Review this'};
  let judges=0;
  const judge=async()=>{judges++;return true;};
  await bench.practice(cfg,[task],judge,dir);
  assert.equal(judges,0);
  fs.writeFileSync(path.join(dir,'practice-start'),'2020-01-01');
  await bench.practice(cfg,[{...task,training:'off'},task],judge,dir);
  await bench.practice(cfg,[task],judge,dir);
  assert.equal(judges,1);
  assert.match(bench.practiceSummary(dir),/1\/1 matched/);
});
