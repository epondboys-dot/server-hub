'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {tradingserver}=require('../software-updates');
const now=Date.now();
test('Ubuntu helper emits a numeric zero for an empty list and never certifies truncated lists',()=>{
    const file=require('node:path').join(__dirname,'../../desk-remote/jarvis-desk-command.sh');
    const program=require('node:fs').readFileSync(file,'utf8').match(/awk '([^'\n]*APT-COMPLETE[^'\n]*)'/)[1];
    const run=n=>require('node:child_process').execFileSync('awk',
      [program],{encoding:'utf8',input:'Listing...\n'+'pkg/stable 2 amd64 [upgradable from: 1]\n'.repeat(n)}).trim();
    assert.equal(run(0),'APT-COMPLETE 0');
    assert.match(run(300),/APT-COMPLETE 300$/);
    assert.doesNotMatch(run(301),/APT-COMPLETE/);
  });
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
