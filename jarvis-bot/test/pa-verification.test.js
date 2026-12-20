'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {create}=require('../pa-verification');
const item={id:'KB1234567',uid:'11223344-abcd-abcd-1234-112233445566',rev:2};
function fixture(){
  let clock=0;
  const dir=fs.mkdtempSync(path.join(os.homedir(),'follow-up-'));
  const load=()=>create(dir,()=>clock);
  return {load,advance:minutes=>clock+=minutes*60000};
}
test('restarting the bot and retrying delivery never repeats a verified operation',async()=>{
  const {load,advance}=fixture();
  load().begin({...item,ignored:'private'});
  let calls=0,posts=0;
  const deps={busy:()=>false,worker:async(op,ms,input)=>{
    calls++;
    assert.equal(op,'verifyupdate');
    assert.deepEqual(JSON.parse(input),item);
    return '@@verified {"result":"installed","restart":false}';
  },post:m=>{
    assert.match(m,/revision 2.*verified.*No Windows restart flag/);
    assert.doesNotMatch(m,/private/);
    if(++posts===1)throw Error('offline');
  }};
  const watcher=load();
  await watcher.tick(deps);
  advance(2);
  await watcher.tick({...deps,busy:()=>true});
  assert.equal(calls,0);
  await assert.rejects(Promise.all([watcher.tick(deps),watcher.tick(deps)]),/offline/);
  advance(5);
  await load().tick(deps);
  advance(5);
  await load().tick(deps);
  assert.equal(calls,1);
  assert.equal(posts,2);
});
test('missing evidence has a bounded retry budget, never assumes success, and expires when busy',async()=>{
  const {load,advance}=fixture();
  const watcher=load(),posts=[];
  assert.throws(()=>watcher.begin({...item,id:'untrusted'}));
  watcher.begin(item);
  let calls=0;
  const worker=async()=>['@@verified {}','private','@@verified {"result":"unknown"}'][calls++];
  for(let i=0;i<5;i++){
    advance(5);
    await watcher.tick({busy:()=>false,worker,post:m=>posts.push(m)});
  }
  assert.equal(calls,3);
  assert.equal(posts.length,1);
  assert.match(posts[0],/installation unverified.*Restart status unknown/);
  assert.doesNotMatch(posts[0],/private/);
  watcher.begin(item);
  advance(91);
  await watcher.tick({busy:()=>true,worker,post:m=>posts.push(m)});
  assert.equal(posts.length,2);
  assert.equal(calls,3);
});
test('missing restart evidence cannot produce a normal health summary',()=>{
  const h=require('../health');
  const readings=h._test.pcReadings({rebootPending:null,restartSignals:{wu:false,cbs:false,system:null}},h._test.T({}),'pa');
  const report={at:Date.now(),machines:[{name:'PA PC',online:true,readings}],peers:[]};
  assert.match(h.format(report),/missing Windows Update system info/);
  assert.doesNotMatch(h.format(report)+h.oneLine(report),/normal range|all normal/);
});
test('recent boot and another restart requirement are separate readings',()=>{
  const h=require('../health');
  const readings=(extra={})=>h._test.pcReadings({uptimeHours:0,rebootPending:null,restartSignals:{wu:false,cbs:false,system:null},...extra},h._test.T({}),'pa');
  const value=(key,extra)=>readings(extra).find(r=>r.key==='pa.'+key).value;
  assert.equal(value('uptime'),'under 1 h');
  assert.equal(value('uptime',{uptimeMinutes:2}),'2 min');
  assert.match(value('reboot'),/unknown.*both registry flags clear/);
  assert.equal(value('reboot',{rebootPending:true}),'pending');
  assert.doesNotMatch(value('reboot',{restartSignals:{wu:null,cbs:false,system:null}}),/flags clear/);
});
test('PA restart uncertainty is quieter but a new pending flag alerts immediately',t=>{
  const h=require('../health');
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const report=(flag,desktop)=>{
    const rows=h._test.pcReadings({rebootPending:flag,restartSignals:{wu:false,cbs:false,system:flag,desktop}},h._test.T({}),'pa');
    return {machines:[{name:'PA PC',online:true,readings:rows.filter(r=>r.key==='pa.reboot')}]};
  };
  assert.match(h.alerts(report(null,'unavailable'))[0],/Desktop check unavailable/);
  now+=7*3600000;
  assert.deepEqual(h.alerts(report(null,'unavailable')),[]);
  assert.match(h.alerts(report(true,'verified'))[0],/pending.*checked on desktop/);
  assert.match(h.alerts(report(false,'verified'))[0],/Back to normal/);
});

test('PA alert delivery survives bot restarts, retries failed sends and requires a clear reading',async t=>{
  const h=require('../health');
  const file=path.join(fs.mkdtempSync(path.join(os.homedir(),'pa-alert-')),'marker.json');
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const report=flag=>({machines:[{name:'PA PC',online:true,readings:flag==='missing'?[]:
    h._test.pcReadings({rebootPending:flag},h._test.T({}),'pa').filter(r=>r.key==='pa.reboot')}]});
  const sent=[],send=async lines=>sent.push(...lines);
  const first=h.alertPublisher(file);
  await assert.rejects(first(report(null),async()=>{throw Error('offline');}));
  assert.equal(fs.existsSync(file),false);
  await first(report(null),send);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{at:now,restart:null});
  now+=7*3600000;
  const second=h.alertPublisher(file);
  await second(report('missing'),send);
  await second(report(undefined),send);
  assert.equal(sent.length,1);
  now+=18*3600000;
  await second(report(null),send);
  assert.equal(sent.length,2);
  await h.alertPublisher(file)(report(true),send);
  assert.match(sent[2],/pending/);
  await h.alertPublisher(file)(report(false),send);
  assert.match(sent[3],/Back to normal/);
  assert.equal(fs.existsSync(file),false);
});
