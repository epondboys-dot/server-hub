'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const control=require('../repair-control'),role=require('../research-role');
const tag='inkling-2-mini:26b-a5b-nvfp4',digest='a'.repeat(64);
const cfg={OLLAMA_RESEARCH_MODEL:tag,researchDigest:digest,OLLAMA_AGENT_MODEL:'brain:1'};
const check={model:tag,digest,results:[1,2,3].map(()=>({passed:true}))};
test('research confirmation is typed, role-specific, persistent and independent of repair',async()=>{
  const ctx={author:'a',channel:'hq',home:'hq',owner:true,guild:true};
  const config={OLLAMA_AGENT_MODEL:'brain:1',OLLAMA_REPAIR_MODEL:'muse:1'};
  const create=()=>control.create({role:'research',cfg:config,verify:async()=>digest,ready:()=>role.ready(config,check)});
  const cmd='use local research '+tag,r=create();
  assert.ok(require('../brain-relay').held(cmd));
  assert.equal(await r.run(cmd,{...ctx,brain:true}),null);
  assert.equal(await r.run(cmd,{...ctx,owner:false}),null);
  assert.match(await r.run(cmd,ctx),/within 5 minutes/);
  assert.equal(await r.run('confirm use local repair '+tag,ctx),null);
  assert.equal(config.OLLAMA_RESEARCH_MODEL,'');
  await r.run('confirm '+cmd,ctx);
  assert.equal(config.OLLAMA_RESEARCH_MODEL,tag);
  const next=create();
  assert.match(await next.run('use local research status',ctx),/Active/);
  assert.equal(config.OLLAMA_AGENT_MODEL,'brain:1');
  assert.equal(config.OLLAMA_REPAIR_MODEL,'muse:1');
  await next.run('use local research off',ctx);
  await next.run('confirm use local research off',ctx);
  assert.equal(role.ready(config,check),false);
});
test('only a matching complete check routes research, with one local fallback and no retry on cancellation',async()=>{
  const calls=[];
  const run=async c=>{calls.push(c.OLLAMA_AGENT_MODEL);if(c.verifiedResearch)throw Error();return 'fallback';};
  for(const record of [null,{...check,digest:'old'},{...check,results:[]},{...check,results:[...check.results.slice(1),{passed:false}]}])
    assert.equal(role.ready(cfg,record),false);
  assert.equal(await role.ask(cfg,check,{},{run}),'fallback');
  assert.deepEqual(calls,[tag,'brain:1']);
  await assert.rejects(role.ask({...cfg,researchSignal:AbortSignal.abort()},check,{},{run}));
  assert.equal(calls.length,2);
  assert.equal(await role.ask(cfg,check,{},{run:async c=>c.verifiedResearch?'unsure':'unexpected'}),'unsure');
});
test('research calls reject changed weights before sending content and discard truncated answers',async t=>{
  let revision=digest,calls=0;
  t.mock.method(global,'fetch',async(url,opts)=>{
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    if(url.endsWith('/api/tags'))return Response.json({models:[{name:tag,digest:revision}]});
    calls++;
    const req=JSON.parse(opts.body);
    assert.equal(req.think,undefined);
    assert.equal(req.options.num_predict,4096);
    return Response.json({message:{content:'partial'},done_reason:'length'});
  });
  const chat=()=>require('../local-agent')._test.chat(role.specialist(cfg),[],5000);
  await assert.rejects(chat(),/Incomplete/);
  revision='b'.repeat(64);
  await assert.rejects(chat(),/revision/);
  assert.equal(calls,1);
});
