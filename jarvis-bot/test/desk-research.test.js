'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const watch=require('../desk-research'),desk=require('../desk'),{alerts}=require('../health');
const start=Date.parse('2026-12-21T22:35Z');
test('only known SEC failure reasons appear and successful readings drop old errors',async()=>{
  const {remote,d}=fixture();
  d.sec='failed';d.secFailure='limited';
  assert.match(await desk.brainRead({},'research',remote),/SEC filings · failed · rate limited/);
  for(const reason of ['private','__proto__','constructor',{},undefined]){
    d.secFailure=reason;
    assert.equal(watch.secReport(d),'failed');
  }
  d.sec='fresh';d.secFailure='limited';
  assert.equal(watch.secReport(d),'fresh');
});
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
test('weekly reports stay pending until delivered, reject stale data and never include provider text',async t=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'weekly-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {research,remote,d,report}=fixture();
  const row={complete:true,weekUntil:start,report,shadow:{checks:3,signals:2,entries:2,
    exits:1,stops:0,expired:0,missing:1,holding:false,pending:false,blocked:true,netCents:-21,last:'private'}};
  research.history=[row];
  research.autoRenew=true;research.renewal='renewed';
  const brief=()=>watch.weeklyBrief({},remote,start+1,dir);
  assert.equal(await brief(),null);
  d.mode='paper';
  const first=await brief();
  assert.match(first.text,/Paper week ending.*ET\n0\/8 failed/);
  assert.match(first.text,/Simulated net on closed examples \$-0.21 .* excludes unpriced/);
  assert.match(first.text,/Weekly renewal on/);
  assert.doesNotMatch(first.text,/private/);
  assert.equal(await watch.weeklyBrief({},remote,start+604800000,dir),null);
  const retry=await brief();
  assert.equal(retry.text,first.text);
  retry.delivered();
  assert.equal(await brief(),null);
  row.shadow.entries=10;
  assert.doesNotMatch(watch.performance(row),/closed examples/);
  row.report.failures=100;
  assert.match(watch.performance(row),/Coverage totals unavailable/);
});
test('blocked renewals alert without exposing raw failure details',async()=>{
  const {research,remote}=fixture();
  Object.assign(research,{autoRenew:true,enabled:false,renewal:'failed'});
  const h=await watch.health({},remote);
  assert.equal(h.level,'warn');
  assert.match(h.value,/safety checks blocked/);
  research.renewal='private';
  assert.doesNotMatch(watch.renewal(research),/private/);
});
test('research-only coverage is separate, bounded and shown in the weekly brief',async()=>{
  const {remote,research,report}=fixture();
  const sample={checks:4,recent:2,failed:1,news:4,discussion:2,halts:3};
  report.expanded={MSFT:sample,IWM:{...sample,news:5},NVDA:{...sample,failed:4},private:sample};
  research.next='IWM';
  research.feeds=['AAPL','SPY','QQQ','IWM','MSFT','NVDA','private'].map(symbol=>({symbol}));
  research.last={symbol:'NVDA',at:start,reason:'Research only, no headline trial'};
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/next IWM/);
  assert.match(text,/Last stock check · NVDA/);
  assert.match(text,/NVDA · no paper timing/);
  assert.match(text,/Extra research only · MSFT 2\/4 recent, 1 failed/);
  assert.doesNotMatch(text,/private|IWM 2\/4|NVDA 2\/4/);
  assert.match(watch.performance({weekUntil:start,report,complete:true}),/MSFT 2\/4/);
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
