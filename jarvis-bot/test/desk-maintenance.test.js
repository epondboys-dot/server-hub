'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {tradingserver}=require('../software-updates');
const now=Date.now();
async function fallback(maintenance){
  const seen=[];
  const report=await tradingserver({}, {now,remote:async(_,cmd)=>{
    seen.push(cmd);
    return cmd==='updates'?{ok:false,out:'REFUSED: legacy'}:{ok:true,out:JSON.stringify({maintenance})};
  }});
  assert.deepEqual(seen,['updates','status']);
  assert.doesNotMatch(JSON.stringify(report),/sudo|setup-desk|private/);
  assert.match(report.summary,/partial/);
  return report;
}
test('legacy summary reports only recent aggregate counts and explicit reboot flags',async()=>{
  const m={at:now-100,packages:24,security:7,reboot:true,text:'private'};
  const r=await fallback(m);
  assert.match(r.summary,/24 \(7 security\).*restart pending/);
  assert.deepEqual(r.items.map(i=>i.key),['restart']);
  for(const data of [null,{...m,at:now+1},{...m,at:now-86400001},{...m,security:25},{...m,packages:'private'}]){
    const report=await fallback({...data,reboot:null});
    assert.match(report.summary,/count unknown.*restart unknown/);
    assert.deepEqual(report.items,[]);
  }
});
test('timestamped owner inventory stays distinct from the Ubuntu login notice',async()=>{
  const m={at:now-125000,source:'apt-list',packages:2,security:1,reboot:false};
  const r=await fallback(m);
  assert.match(r.summary,/package list 2 \(1 security label\).*2 min ago.*no restart flag/);
  assert.match((await fallback({...m,source:'private'})).summary,/cached count/);
  assert.match((await fallback({...m,at:now+1})).summary,/count unknown/);
});
test('dedicated Ubuntu inventory remains preferred',async()=>{
  const r=await tradingserver({},{remote:async(_,cmd)=>{
    assert.equal(cmd,'updates');
    return {ok:true,out:'OS Ubuntu\nREBOOT-REQUIRED no\nAPT-COMPLETE 0'};
  }});
  assert.deepEqual(r.notes,[]);
  assert.match(r.summary,/no restart flag/);
});
