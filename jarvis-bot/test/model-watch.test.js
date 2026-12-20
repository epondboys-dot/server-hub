'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const w=require('../model-watch');
test('public source checks are bounded, cached and never turn proposals into downloads',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'watch-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  let calls=[],hash='0123456789ab';
  const fetchText=async url=>{
    calls.push(url);
    if(url.includes('github'))return JSON.stringify([{number:7,title:'toy2: support Toy 2'},{number:8,title:'support @everyone'}]);
    if(url.includes('library?sort=newest'))return '<a href="/library/toy2"><a href="/library/../bad">';
    return '<a href="/library/toy2:4b">toy2:4b '+hash+' 4GB - 6GB Text, Image input</a><a href="/library/toy2:cloud">0123456789ab 2GB</a>';
  };
  const cfg={MODEL_WATCH_FAMILIES:'toy2,../../bad',OLLAMA_MODEL:'private:tag'};
  const d=await w.refresh(cfg,{dir,now:1,fetchText});
  assert.equal(d.catalog.length,1);
  assert.deepEqual(d.catalog[0].roles,['fast','vision']);
  assert.equal(d.catalog[0].gb,6);
  assert.match(w.report(d),/unconfirmed.*Toy 2/);
  assert.doesNotMatch(w.report(d),/everyone/);
  await w.refresh(cfg,{dir,now:2,fetchText});
  assert.equal(calls.length,3);
  assert.doesNotMatch(calls.join(' '),/private|bad|pull\//);
  hash='111111111111';
  assert.deepEqual((await w.refresh(cfg,{dir,now:90000000,fetchText})).changes,['toy2:4b']);
  const failed=await w.refresh(cfg,{dir,now:180000000,fetchText:async()=>{throw Error('hidden');}});
  assert.match(w.report(failed),/Incomplete scan/);
  assert.deepEqual(failed.catalog[0].hash,hash);
  assert.equal(failed.catalog[0].observedAt,90000000);
  assert.match(w.report(failed),/111111111111 · cached/);
  const fresh=await w.refresh({...cfg,MODEL_WATCH_FAMILIES:'toy2,toy3'},{dir,now:180000001,fetchText});
  assert.ok(calls.some(url=>url.endsWith('/toy3/tags')));
  assert.equal(fresh.catalog[0].observedAt,fresh.checked);
  assert.equal(await w.refresh({MODEL_WATCH:'off'},{dir,fetchText}),null);
});
test('watch tracks new local coding families outside the top three and ignores remote variants',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'watch-'));
  const d=await w.refresh({},{dir,now:1,fetchText:async url=>{
    if(url.includes('github'))return '[]';
    if(url.includes('sort=newest'))return '<a href="/library/recent">';
    return '<a href="/library/muse-glimmer-1.5:30b">f43e38a7abe8 19GB Text, Image input</a><a href="/library/muse-glimmer-1.5:test">f43e38a7abe8 19GB Cloud</a>';
  }});
  assert.deepEqual(d.catalog.map(x=>x.model),['muse-glimmer-1.5:30b']);
  assert.ok(d.configured.includes('inkling-2-mini'));
});

test('large releases stay visible without crowding out practical local candidates',async()=>{
  const dir=fs.mkdtempSync(path.join(os.homedir(),'radar-'));
  const d=await w.refresh({},{dir,now:1,fetchText:async url=>{
    if(url.includes('github'))return '[]';
    if(url.includes('sort=newest'))return '<a href="/library/recent">';
    const name=url.split('/').at(-2);
    const gb=name==='deepseek-v4.1-flash'?'511GB':name==='deepseek-coder-v2'?'8.9GB':'19GB - 20GB';
    return '<a href="/library/'+name+':latest">0123456789ab '+gb+' Text input</a>';
  }});
  d.changes=['deepseek-v4.1-flash:latest','deepseek-coder-v2:latest'];
  assert.equal(d.configured.length,9);
  assert.match(w.report(d),/deepseek-v4.1-flash 511 GB/);
  assert.doesNotMatch(w.report(d,true),/511 GB|deepseek-v4.1-flash:latest/);
  assert.match(w.report(d,true),/1 newly observed local/);
  assert.deepEqual(d.catalog.find(r=>r.model==='deepseek-coder-v2:latest').roles,['repair']);
  assert.match(w.report(d),/devstral-small-2:latest/);
});
