'use strict';
require('./isolate-home');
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

test('recommendations require stable revisions, sufficient owner evidence and independent research',()=>{
  const rows=[{name:'old',ownerPassed:7,researchPassed:true},{name:'new',ownerPassed:8,researchPassed:true}];
  const decide=(n,stable=true)=>bench.evidence('agent',Array(n),rows,stable);
  assert.match(decide(2),/Need 10/);
  assert.match(decide(10,false),/revisions/);
  assert.deepEqual(decide(10),{pick:'new'});
  assert.match(decide(11),/accuracy/);
  rows[1].researchPassed=false;
  assert.match(decide(10),/research/);
  rows[0].errors=1;
  assert.match(decide(10),/Incomplete/);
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
  let loaded = names.map(name=>({name,size_vram:20e9}));
  let candidateAnswer='{"project":"hub","action":"none","intent":"look","request":"case","then":[]}';
  const server=http.createServer(async(req,res)=>{
    res.setHeader('content-type','application/json');
    if(req.url==='/api/show') return res.end('{"details":{"family":"qwen"}}');
    if(req.url==='/api/tags') return res.end(JSON.stringify({models:names.map((name,i)=>({name,size:2e9,digest:String(i).repeat(64)}))}));
    if(req.url==='/api/ps') return res.end(JSON.stringify({models:loaded}));
    if(req.url==='/api/version') return res.end('{"version":"stand-in"}');
    let data='';
    for await(const chunk of req) data+=chunk;
    const j=JSON.parse(data);
    if(!j.stream) return res.end('{"message":{"content":"OK"}}');
    prompts.push(j);
    const answer=j.model==='candidate:2'?(typeof candidateAnswer === 'function' ? candidateAnswer() : candidateAnswer):'{"intent":"chat","project":null,"action":null}';
    res.write(JSON.stringify({message:{content:answer}})+'\n');
    res.end('{"done":true,"eval_count":8,"eval_duration":1000000000}\n');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const cfg={OLLAMA_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_MODEL:names[0]};
  const rows=Array.from({length:200},(_,i)=>fixture(i));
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
  assert.ok(prompts.every(p => JSON.stringify(p.format) === JSON.stringify(require('../router-prompt').schema())));
  assert.match(report,/8\.0 .*20\.0 GB/);
  assert.match(report,/peak total loaded model VRAM 40\.0 GB/);
  assert.match(report,/same model as main brain/);
  assert.match(report,/candidate:2:.*main brain present in [1-9][0-9]*\/[1-9][0-9]* candidate snapshots/);
  const expected=rows.filter(bench.heldOut).length;
  assert.equal(prompts.length,2*expected);
  assert.deepEqual(prompts.slice(0,expected).map(p=>p.messages),prompts.slice(expected).map(p=>p.messages));
  assert.ok(prompts.every(p=>p.messages.every(m=>m.role!=='assistant')));
  assert.equal(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith('-fast.md'))),'utf8').trim(),report);
  const evidence=JSON.parse(fs.readFileSync(path.join(dir,'model-evidence.jsonl'),'utf8'));
  assert.equal(evidence.recommendation,'candidate:2');
  assert.equal(evidence.scores[1].ownerPassed,expected);
  assert.match(await bench.modelReview(cfg,dir),/review candidate candidate:2/);
  assert.match(await bench.modelReview({...cfg,OLLAMA_FAST_MODEL:'candidate:2'},dir),/weights changed/);
  assert.match(await bench.modelReview(cfg,dir,Date.now()+31*86400000),/older than 30 days/);
  const ledger=path.join(dir,'model-evidence.jsonl');
  fs.appendFileSync(ledger,JSON.stringify({...evidence,routerSuite:undefined})+'\n');
  assert.match(await bench.modelReview(cfg,dir),/routing tests changed/);
  for(const change of [{scores:[null]},{at:'invalid'},{at:'2099-01-01T00:00:00.000Z'},
    {scores:evidence.scores.map(s=>({...s,errors:1}))},{recommendation:'unlisted:1'}]){
    fs.appendFileSync(ledger,JSON.stringify({...evidence,...change})+'\n');
    assert.doesNotMatch(await bench.modelReview(cfg,dir),/review candidate/);
  }
  fs.appendFileSync(ledger,JSON.stringify(evidence)+'\n{');
  assert.match(await bench.modelReview(cfg,dir),/invalid comparison/);
  await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(await bench.modelReview(cfg,dir),/review candidate candidate:2/);
  assert.doesNotMatch(JSON.stringify(evidence),/case 1|Route this/);
  const sample = fixture(99999);
  const conflict = structuredClone(sample);
  conflict.messages[2].content=JSON.stringify({intent:'chat',project:null,action:null});
  const diagnosticFile=path.join(home,'counts.jsonl');
  fs.writeFileSync(diagnosticFile,[...rows,rows[0],sample,conflict,fixture('private',{profile:'x3'})].map(e=>JSON.stringify(e)).join('\n'));
  assert.match(bench.readiness(diagnosticFile),new RegExp(expected+'/20 held out for evaluation, '+(rows.length-expected)+'/300'));
  const research=t.mock.method(require('../research-check'),'run',async()=>({results:[1,2,3].map(n=>({label:'fixture '+n,passed:true,detail:'passed'}))}));
  const plan=Array.from({length:50},(_,i)=>fixture(i,{kind:'plan',key:'T'+i+':plan',task:'T'+i,agent:'claude',verdict:'approved'})).find(bench.heldOut);
  fs.writeFileSync(diagnosticFile,JSON.stringify(plan));
  const offset=prompts.length;
  const paired=await bench.run(cfg,'thinking',[],async()=>false,{dir,file:diagnosticFile});
  assert.match(paired,/0 improved, 0 regressed, 0 both passed, 1 both missed, 0 incomplete/);
  assert.match(paired,/1 paired resident cases/);
  assert.match(paired,/plan T\d+ miss/);
  assert.match(paired,/resident, first \d+ ms, complete \d+ ms/);
  const requests=prompts.slice(offset);
  assert.deepEqual(requests.map(p=>p.think),[false,false,'low','low']);
  assert.deepEqual(requests[1].messages,requests[3].messages);
  assert.deepEqual(research.mock.calls[0].arguments[2],research.mock.calls[1].arguments[2]);
  assert.match(await bench.run(cfg,'thinking',['fresh'],null,{dir,file:diagnosticFile}),/No new held-out/);
  const newer=Array.from({length:50},(_,i)=>({...plan,meta:{...plan.meta,task:'T'+(i+100)}})).find(bench.heldOut);
  fs.appendFileSync(diagnosticFile,'\n'+JSON.stringify(newer));
  const nextReport=await bench.run(cfg,'thinking',['fresh'],async()=>true,{dir,file:diagnosticFile});
  assert.match(nextReport,/fresh .* 1 owner examples/);
  assert.match(nextReport,/plan T\d+ pass/);
  candidateAnswer='Check the BTB inbox';
  let judged=0;
  const protectedReport=await bench.run(cfg,'agent',[names[1]],async()=>{judged++;return true;},{dir,file:diagnosticFile});
  assert.equal(judged,2); // Only the two baseline replies reach the stand-in judge.
  assert.doesNotMatch(protectedReport,/BTB inbox/);
  assert.match(protectedReport,/generation\/scoring error/);
  candidateAnswer='{"project":"hub","action":"none","intent":"look","request":"case","then":[]}';
  prompts.splice(offset);
  assert.match(await bench.inventory(cfg),/baseline:1 .*fast, agent/);
  assert.match(await bench.inventory({...cfg,OLLAMA_REPAIR_MODEL:'candidate:2'}),/candidate:2 .*repair/);
  const examples=rows.map(e=>({text:e.messages[1].content,route:JSON.parse(e.messages[2].content)}));
  await bench.practiceRoutes({...cfg,BAKEOFF_BACKGROUND:'off'},examples,dir);
  assert.equal(prompts.length,offset);
  await bench.practiceRoutes(cfg,examples,dir);
  assert.equal(prompts.length,offset+1);
  assert.match(bench.routeSummary(cfg,examples,dir),/0\/1 correct/);
  assert.match(bench.routeSummary({...cfg,OLLAMA_MODEL:names[1]},examples,dir),/no completed/);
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
  assert.match(wrong,/90% routing accuracy screening floor/);
  let attempts=0;
  candidateAnswer=()=>++attempts===1 ? '{"intent":"look","project":"hub","action":null}' : '{"intent":"chat","project":null,"action":null}';
  const lowAccuracy=await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(lowAccuracy,/No decisive recommendation/);
  assert.match(lowAccuracy,/90% routing accuracy screening floor/);
  candidateAnswer='token=abcdefghijklmnopqrstuvwxyz @everyone';
  const malformed = await bench.run(cfg,'fast',[names[1]],null,{dir,file});
  assert.match(malformed,/invalidRoute/);
  assert.match(malformed,/No decisive recommendation/);
  assert.match(malformed,/masked/);
  assert.doesNotMatch(malformed,/abcdefghijklmnopqrstuvwxyz|@everyone/);
  candidateAnswer='{"project":"hub","action":null,"intent":"look"}';
  const smallFile=path.join(home,'small.jsonl');
  fs.writeFileSync(smallFile,rows.filter(bench.heldOut).slice(0,4).map(e=>JSON.stringify(e)).join('\n'));
  candidateAnswer=JSON.stringify({intent:'look',project:'hub',action:null,then:[{intent:'work',project:'retro',request:'private follow-up'}]});
  const extra=await bench.run(cfg,'fast',[names[1]],null,{dir,file:smallFile});
  assert.match(extra,/candidate:2 \| 0\/4/);
  assert.match(extra,/unexpected steps or context/);
  assert.doesNotMatch(extra,/private follow-up/);
  candidateAnswer='{"project":"hub","action":null,"intent":"look"}';
  loaded = [{name:names[1],size_vram:4.5e9}];
  const preliminary = await bench.run(cfg,'fast',[names[1]],null,{dir,file:smallFile});
  assert.match(preliminary,/Preliminary: 4\/20/);
  assert.match(preliminary,/No decisive recommendation/);
  assert.match(preliminary,/peak total loaded model VRAM 4\.5 GB/);
  assert.match(preliminary,/main brain present in 0\/[1-9][0-9]* candidate snapshots/);
  loaded = [{name:names[1]}];
  const unknown = await bench.run(cfg,'fast',[names[1]],null,{dir,file:smallFile});
  assert.match(unknown,/candidate:2: peak total loaded model VRAM unknown/);
  loaded = [];
  const absent = await bench.run(cfg,'fast',[names[1]],null,{dir,file:smallFile});
  assert.match(absent,/candidate:2: peak total loaded model VRAM unknown; residency unknown/);
  const task={id:'T12',profile:'owner',created:new Date().toISOString(),approved:true,agent:'claude',repo:'server-hub',request:'Plan this',plan:'Review this'};
  let judges=0;
  const judge=async()=>{judges++;return true;};
  await bench.practice(cfg,[task],judge,dir);
  assert.equal(judges,0);
  for(const bad of ['broken','2020-02-31','2000','2999-01-01']){
    fs.writeFileSync(path.join(dir,'practice-start'),bad);
    await bench.practice(cfg,[task],judge,dir);
    assert.equal(judges,0);
  }
  fs.writeFileSync(path.join(dir,'practice-start'),'2020-01-01');
  for(const patch of [{status:'superseded'},{dismissed:true},{cancelRequested:true},{autopilot:true},{status:'failed'}]){
    await bench.practice(cfg,[{...task,...patch}],judge,dir);
    assert.equal(judges,0);
  }
  await bench.practice(cfg,[{...task,training:'off'},task],judge,dir);
  await bench.practice(cfg,[task],judge,dir);
  assert.equal(judges,1);
  assert.match(bench.practiceSummary(dir),/1\/1 matched/);
  const badRow={repo:'@everyone',model:'bad',at:new Date().toISOString(),passed:true};
  fs.appendFileSync(path.join(dir,'practice.jsonl'),'null\n'+JSON.stringify(badRow)+'\n{"partial"');
  const summary=bench.practiceSummary(dir);
  assert.match(summary,/1\/1 matched/);
  assert.match(summary,/invalid history records: 3/);
  assert.doesNotMatch(summary,/@everyone/);
});


test('memory checks alternate installed models, preserve settings and disclose missing observations',async t=>{
  const probes=[];
  let mode='both';
  const server=http.createServer(async(req,res)=>{
    res.setHeader('content-type','application/json');
    if(req.url==='/api/tags') return res.end(JSON.stringify({models:[{name:'main:1'},{name:'small:1'}]}));
    if(req.url==='/api/show') return res.end('{"details":{"family":"qwen"}}');
    if(req.url==='/api/ps') {
      if(mode==='unknown') {res.statusCode=503; return res.end('{}');}
      return res.end(JSON.stringify({models:mode==='both'?[{name:'main:1',size_vram:23e9},{name:'small:1',size_vram:5e9}]:[{name:probes.at(-1).model,size_vram:5e9}]}));
    }
    let body='';for await(const chunk of req) body+=chunk;
    probes.push(JSON.parse(body));
    if(mode==='failed') {res.statusCode=500;return res.end('{}');}
    res.end('{"message":{"content":"OK"},"load_duration":123000000}');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>server.close());
  const cfg={OLLAMA_URL:'http://127.0.0.1:'+server.address().port,OLLAMA_AGENT_MODEL:'main:1',OLLAMA_FAST_MODEL:'old:1'};
  const before=JSON.stringify(cfg),dir=path.join(home,'memory');
  assert.match(await bench.run(cfg,'memory',[],null,{dir}),/Use bakeoff memory/);
  assert.match(await bench.run(cfg,'memory',['missing'],null,{dir}),/missing/);
  assert.match(await bench.run(cfg,'memory',['main:1'],null,{dir}),/different/);
  assert.match(await bench.run(cfg,'memory',['bad-cloud:1'],null,{dir}),/local model/);
  assert.equal(probes.length,0);
  const report=await bench.run(cfg,'memory',['small:1'],null,{dir});
  assert.deepEqual(probes.map(p=>p.model),['main:1','small:1','main:1','small:1']);
  assert.ok(probes.every(p=>p.keep_alive==='5m' && p.options.num_ctx===8192 && p.options.num_predict===8));
  assert.match(report,/28.0 GB/);assert.match(report,/4\/4 available snapshots/);assert.match(report,/123 ms/);
  assert.equal(JSON.stringify(cfg),before);
  mode='alone';assert.match(await bench.run(cfg,'memory',['small:1'],null,{dir}),/0\/4 available snapshots/);
  mode='unknown';const unknown=await bench.run(cfg,'memory',['small:1'],null,{dir});
  assert.match(unknown,/loaded memory unknown/);assert.match(unknown,/0\/0 available snapshots/);
  mode='failed';assert.match(await bench.run(cfg,'memory',['small:1'],null,{dir}),/Completed 0\/4 probes/);
  assert.match(fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8'),/comparison incomplete/);
});
