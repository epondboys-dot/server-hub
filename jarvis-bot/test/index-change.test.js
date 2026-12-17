'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');

test('index switches atomically while old searches work and failed changes preserve data',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'index-change-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  process.env.HOME=process.env.USERPROFILE=home;
  process.env.KB_DIR=path.join(home,'kb');
  process.env.KB_PROJECTS=path.join(home,'repos');
  process.env.KB_EMBED_MODEL='old';
  const dir=path.join(home,'hub','tasks');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'tasks.json'),JSON.stringify({tasks:Array.from({length:70},(_,i)=>({
    id:'T'+i,repo:'server-hub',status:'done',summary:'Fixture '+i
  }))}));
  const kb=require('../knowledge');
  const started=Promise.withResolvers(),resume=Promise.withResolvers();
  const requests=[];
  let mode='normal';
  t.mock.method(global,'fetch',async(url,opts)=>{
    const {model,input}=JSON.parse(opts.body);
    if(url.endsWith('/api/show'))return Response.json({details:{family:'test'},remote_model:model==='remote'?'remote':''});
    assert.ok(url.endsWith('/api/embed'));
    requests.push(model);
    if(mode==='rotate' && input[0]==='test'){
      mode='normal';
      set('new');
      await kb.reindex();
    }
    if(mode==='wait' && model==='new'){started.resolve();await resume.promise;}
    if(mode==='stop')kb.stopReindex();
    opts.signal.throwIfAborted();
    return Response.json({embeddings:input.map((v,i)=>mode==='bad' && i===1?[1]:
      model==='old'?[1,0]:[0,1,0])});
  });
  const learn=()=>kb.learn({cards:false,log(){}});
  const search=()=>kb.search('test',2,'server-hub');
  const set=model=>kb.configure({KB_EMBED_MODEL:model});
  assert.deepEqual(await kb.reindex(),{unchanged:true});
  const first=await learn();
  assert.equal(first.embedded,70);
  const before=kb.stats();
  set('new');mode='wait';
  const migration=kb.reindex();
  await started.promise;
  try{
    assert.deepEqual(await kb.reindex(),{busy:true});
    assert.deepEqual(await learn(),{busy:true});
    assert.equal((await search())[0].score,1);
    assert.equal(requests.at(-1),'old');
  }finally{resume.resolve();}
  assert.equal((await migration).embedded,70);
  assert.deepEqual(before,kb.stats());
  assert.equal((await search())[0].score,1);
  assert.equal(requests.at(-1),'new');
  assert.deepEqual(await kb.reindex(),{unchanged:true});
  set('broken');mode='bad';
  await assert.rejects(kb.reindex(),/dimensions/);
  mode='stop';
  await assert.rejects(kb.reindex(),/abort/i);
  mode='normal';set('remote');
  await assert.rejects(kb.reindex(),/local weights/);
  assert.equal((await search())[0].score,1);
  assert.equal(requests.at(-1),'new');
  set('old');
  assert.equal((await learn()).embedded,70);
  assert.equal((await learn()).embedded,0);
  const db=new DatabaseSync(path.join(process.env.KB_DIR,'kb.sqlite'));
  try{db.exec("DELETE FROM meta WHERE key='embedModel'");}finally{db.close();}
  mode='normal';
  await assert.rejects(search(),/dimensions/);
  assert.equal(requests.at(-1),'nomic-embed-text');
  assert.equal((await kb.reindex()).embedded,70);
  assert.match(kb.modelStatus(),/Search index · old · configured old/);
  const expected=await search();
  assert.equal(expected.length,2);
  assert.ok(expected.every(row=>!('embedding' in row) && row.project==='server-hub'));
  const count=requests.length;
  assert.deepEqual(await kb.search('test',2,'another-project'),[]);
  assert.equal(requests.length,count);
  mode='rotate';
  assert.deepEqual(await search(),expected);
  assert.equal(requests[count],'old');
  assert.equal(requests.at(-1),'new');
  const signal=AbortSignal.abort();
  await assert.rejects(kb.search('test',2,null,signal),/abort/i);
});
