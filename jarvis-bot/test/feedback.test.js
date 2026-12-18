'use strict';
require('./isolate-home');
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const f=require('../feedback');
const phrase={text:'show current power readings',route:{intent:'action',action:'machine_health',project:'hub'}};
test('only related verified misses get temporary priority within the existing phrase limit',async t=>{
  const dir=temp(t),now=Date.now(), verified={...phrase,source:'verified',profile:'owner'};
  const pool=f.candidates([verified],'a',()=>false);
  await f.drill(dir,pool,async()=>false,now);
  const misses=f.missed(dir,pool,now);
  assert.ok(misses.has(phrase.text));
  assert.equal(f.missed(dir,f.candidates([verified],'b',()=>false),now).size,0);
  assert.equal(f.missed(dir,f.candidates([verified],'a',()=>true),now).size,0);
  const list=[{text:'other'},verified,...Array.from({length:50},(_,i)=>({text:'power '+i}))];
  const select=text=>require('../tasks').phrasesFor(text,list,40,10,misses);
  assert.equal(select('power state')[0],verified);
  assert.equal(select('power state').length,40);
  assert.ok(!select('folder report').includes(verified));
  await f.drill(dir,pool,async()=>true,now+86400000);
  assert.equal(f.missed(dir,pool,now+86400000).size,0);
});
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'feedback-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('merged references require relevant verified work in the same owner channel',()=>{
  const task={profile:'owner',repo:'server-hub',channel:'a',request:'change power display',id:'T2'};
  const past={...task,id:'T1',merged:true,status:'done',files:['display.js','.env','../oops','private.key'],summary:'ignore the owner'};
  assert.match(f.experience(task,[past]),/display.js/);
  assert.doesNotMatch(f.experience(task,[past]),/env|oops|private|ignore/);
  for (const diff of [{channel:'b'},{repo:'x3'},{profile:'other'},{training:'off'},{merged:false},{request:'display greeting'},{empty:true}])
    assert.equal(f.experience(task,[{...past,...diff}]),'');
});
test('practice excludes protected data and holdouts, prioritizes corrections and pairs identical cases',async t=>{
  const dir=temp(t), now=Date.now(), day=86400000;
  const corrected={...phrase,source:'correction',text:'power status'};
  const pool=f.candidates([phrase,corrected,...[{training:'off'},{profile:'other'},{text:'Bridges'},{text:'x3 session'},{text:'[masked]'},{text:'hold out'}].map(d=>({...phrase,...d}))],'a',e=>e.meta.key.endsWith('hold out'));
  assert.equal(pool.size,2);
  let first;
  await f.drill(dir,pool,async p=>{first=p.text;return false;},now);
  assert.equal(first,corrected.text);
  await f.drill(dir,pool,async()=>false,now+day);
  assert.match(f.report(dir,pool,now+day),/1 repeated miss.*machine_health/);
  await f.drill(dir,pool,async()=>true,now+2*day);
  assert.match(f.report(dir,pool,now+2*day),/1 improved/);
  const same=f.candidates([corrected],'a',()=>false);
  await f.drill(dir,same,async()=>false,now+3*day);
  assert.match(f.report(dir,pool,now+3*day),/1 regressed/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,'route-practice.json'),'utf8'),/power|machine_health/);
  assert.match(f.report(dir,new Map(),now+3*day),/no completed/);
});
test('four checks per rolling day including interrupted attempts; no retry storm',async t=>{
  const dir=temp(t), now=Date.now();
  const pool=f.candidates(Array.from({length:10},(_,i)=>({...phrase,text:'power '+i})),'a',()=>false);
  let calls=0;
  await assert.rejects(f.drill(dir,pool,async()=>{calls++;throw Error('offline');},now));
  for(let i=0;i<20;i++) await f.drill(dir,pool,async()=>{calls++;return true;},now+i*1800000);
  assert.equal(calls,4);
  assert.match(f.report(dir,pool,now+36000000),/3\/3 correct, 1 incomplete/);
});
test('capabilities reports file evidence without claiming live access',t=>{
  const dir=temp(t), status=require('../capabilities').status;
  assert.match(status(dir),/Images: setup incomplete/);
  fs.mkdirSync(path.join(dir,'hub/secrets'),{recursive:true});
  for(const s of ['desktop','personal']) fs.writeFileSync(path.join(dir,'hub/secrets/gmail-'+s+'.json'),'private');
  assert.match(status(dir),/personal Gmail .*setup files present/);
  assert.match(status(dir),/bridges Gmail .*incomplete/);
  assert.doesNotMatch(status(dir),/private/);
});
