'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const watch=require('../desk-research'),desk=require('../desk'),{alerts}=require('../health');
const start=Date.parse('2026-12-21T22:35Z');
test('simulation distinguishes gaps from exits and never forwards raw desk fields',async()=>{
  const {remote,research,d}=fixture();
  assert.equal(watch.simulation(research),null);
  const shadow={checks:9,signals:5,entries:3,exits:2,stops:1,expired:2,missing:1,pending:false,
    holding:false,blocked:true,last:'private',netCents:12345};
  research.shadow=shadow;
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/Stock simulation only.*3 entries.*2 exits.*1 unpriced.*locked/);
  assert.doesNotMatch(text,/private|12345/);
  assert.ok(watch.concerns(d).includes('unpriced stock simulations 1'));
  for(const patch of [{missing:0},{entries:9},{expired:-1},{pending:'false'},{stops:3}]){
    research.shadow={...shadow,...patch};
    assert.match(watch.simulation(research).text,/unavailable/);
  }
  research.shadow={unavailable:true};
  assert.ok(watch.concerns(d).includes('stock simulation unavailable'));
});
function fixture(){
  const report={crypto:5,aligned:3,stocks:3,recent:0,attempts:8,news:4,discussion:2,failures:0,
    sources:{news:{checks:3,misses:0,ok:3},depth:{checks:3,misses:3,ok:0}}};
  const research={enabled:true,weekUntil:start+604800000,cryptoActive:true,active:false,next:'AAPL',report,
    selfTest:{passed:true},lastCrypto:{at:start,symbol:'BTC-USD',comparison:'Within 25 bp at capture'},nextCryptoAt:start+900000};
  const d={reader:'webull',readerStatus:'Stale paper read',stockSource:'webull',sec:'unconfigured',research};
  const remote=async(_,command)=>{assert.equal(command,'status');return {ok:true,out:JSON.stringify({running:true,desk:d})};};
  return {research,report,d,remote};
}
test('research is read-only, separates old account status from feed coverage and filters provider text',async()=>{
  const {remote,report,d,research}=fixture();
  assert.equal(desk.isDeskCommand('desk research'),true);
  assert.equal(desk.isDeskCommand('desk research and restart'),false);
  report.sources.private={checks:5,misses:3,ok:2};
  report.sources.halts={checks:5,misses:4,ok:5};
  research.last={symbol:'AAPL',at:start,reason:'private',paperTiming:'private',news:true,halts:'private'};
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/account check is over a minute old/);
  assert.match(text,/waiting for market hours/);
  assert.match(text,/Next crypto due .* ET/);
  assert.match(text,/BTC-USD .* Within 25 bp/);
  assert.match(text,/News 3\/3/);
  assert.match(text,/Recent Webull depth 0\/3/);
  assert.doesNotMatch(text,/private|Nasdaq halts 5\/5/);
  d.sec='private';research.next='private';
  assert.doesNotMatch(await desk.brainRead({},'research',remote),/private/);
  assert.match(await desk.brainRead({},'status',remote),/Crypto aligned 3\/5/);
});
test('show counts per trial group without inventing data from legacy desks',()=>{
  assert.deepEqual(watch.trials(undefined),[]);
  const lines=watch.trials({stock:{continued:5,missing:2,provider:'private'},crypto:{pending:'private'}});
  assert.match(lines.join(' '),/Stock headline trials · 5 continued .*2 missing/);
  assert.doesNotMatch(lines.join(' '),/private|Crypto/);
});
test('alert on repeated misses and failed Stop drills, stay quiet on no evidence and require verified recovery',async()=>{
  const {remote,research,report}=fixture();
  const history=new Map();
  const check=async(fn=remote)=>alerts({machines:[{name:'tradingserver',online:true,readings:[await watch.health({},fn)]}]},21600000,history);
  assert.match((await check())[0],/depth missed 3/);
  assert.deepEqual(await check(),[]);
  assert.deepEqual(await check(async()=>{throw Error('private');}),[]);
  research.cryptoActive=false;
  assert.deepEqual(await check(),[]);
  research.cryptoActive=true;research.selfTest.passed=false;
  assert.match((await check())[0],/drill failed/);
  research.selfTest.passed=true;
  report.sources.depth={checks:4,misses:0,ok:1};
  assert.match((await check())[0],/Back to normal/);
  assert.deepEqual(await check(),[]);
});
test('separate overnight and stock stall alarms, with backward-compatible week state',async()=>{
  const {remote,research,d}=fixture();
  delete research.report.sources;
  research.overdue=true;
  assert.deepEqual(watch.concerns(d),['research overdue']);
  research.stockOverdue=true;
  assert.deepEqual(watch.concerns(d),['stock checks overdue']);
  research.cryptoOverdue=true;
  assert.equal(watch.concerns(d).length,2);
  research.enabled=false;
  assert.equal((await watch.health({},remote)).level,'info');
  assert.deepEqual(watch.concerns(d),[]);
});
