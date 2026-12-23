'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const watch=require('../desk-research'),desk=require('../desk'),{alerts}=require('../health');
const start=Date.parse('2026-12-21T22:35Z');
test('repeated failures trigger bounded diagnostic suggestions, never a second remote request',async()=>{
  const {remote,report,d,research}=fixture();
  d.mode='paper';d.stopped=false;
  let calls=0;
  const result=await watch.health({},async(...args)=>{calls++;return remote(...args);});
  assert.equal(calls,1);
  assert.equal(result.level,'warn');
  assert.match(result.value,/Proposed test .*quote age/);
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/Proposed test .*quote age/);
  report.sources.depth.misses=2;
  report.sources.filings={checks:8,misses:4,ok:4};
  d.sec='fresh';
  assert.equal(watch.investigate(d),'');
  d.sec='failed';
  assert.match(watch.investigate(d),/SEC refresh/);
  d.sec='fresh';
  research.feeds=[{symbol:'SPY',cadence:{samples:5,gaps:2,longestSeconds:170,spanSeconds:440,ageSeconds:20}}];
  assert.equal(watch.investigate(d),'');
  research.active=true;
  assert.match(watch.investigate(d),/Repeated quote gaps · SPY/);
  d.stopped=true;
  assert.equal(watch.investigate(d),'');
});
test('two-session quote review rejects false totals, duplicate dates and untrusted strings',()=>{
  const {continuity}=require('../desk-evidence');
  const sessions=['2026-12-23','2026-12-22'].map(date=>({date,checks:['AAPL','SPY','QQQ'].map(symbol=>
    ({symbol,state:'covered',longest:120,extra:'private'}))}));
  const v={covered:2,sessions},run=()=>continuity({continuity:v});
  assert.match(run(),/2\/2 .*Locks unchanged/);
  sessions[1].checks[1]={symbol:'SPY',state:'gap',longest:151};
  assert.equal(run(),'');v.covered=1;
  assert.match(run(),/1\/2 .*SPY gap/);
  assert.doesNotMatch(run(),/private/);
  sessions[1].checks[1].state='private';assert.equal(run(),'');
  sessions[1].checks[1].state='gap';sessions[1].date=sessions[0].date;
  assert.equal(run(),'');
});
test('Desk status verifies ranks, ties, control and sample gates before showing paper results',async()=>{
  const {research,remote}=fixture();
  assert.equal(watch.leaderboard(research),'');
  const ids=['trend','pullback','breakout','vwap','reversion','news','adaptive','agreement','control'];
  const rows=ids.map((id,i)=>({id,days:6,exits:10,missing:0,drawdown:10,net:100,
    stress:i===8?10:i<2?30:20,rank:i===8?null:i<2?1:3,delta:i===8?null:i<2?20:10,extra:'private'}));
  const b=research.standings={state:'observed',from:start,before:Date.parse('2026-12-30T00:00Z'),
    windows:2,minDays:6,minExits:10,rows};
  const text=await desk.brainRead({},'status',remote);
  assert.match(text,/Paper leaderboard.*8 ranked/);
  assert.match(text,/#1 Pullback · 6d \/ 10 exits · \$0.30 · \$0.20 vs baseline/);
  assert.match(text,/#3 Agreement/);
  assert.match(text,/No filter.*\$0.10 baseline/);
  assert.doesNotMatch(text,/private/);
  assert.ok(text.length<1850);
  const row=rows[0];
  for(const patch of [{rank:2},{delta:99},{id:'private'},{days:5},{exits:9},{missing:1},{net:0},{drawdown:-1}]){
    rows[0]={...row,...patch};
    assert.match(watch.leaderboard(research),/unavailable/);
  }
  rows[0]=row;
  rows.at(-1).missing=1;
  assert.match(watch.leaderboard(research),/unavailable/);
  for(const r of rows)r.rank=r.delta=null;
  assert.match(watch.leaderboard(research),/Trend.*waiting for baseline/);
  assert.match(watch.leaderboard(research),/No filter.*gap/);
  b.minDays=1;
  assert.match(watch.leaderboard(research),/unavailable/);
});
test('parallel comparison is bounded, private and consistent across HQ, Brain and weekly reports',async()=>{
  const {remote,research,d}=fixture();
  const ids=['trend','pullback','breakout','vwap','reversion','news','adaptive','agreement','control'];
  const rows=ids.map(id=>({id,checks:10,evaluated:7,signals:3,entries:2,exits:2,stops:0,expired:1,missing:0,
    pending:false,holding:false,blocked:false,wins:1,net:-20,stress:-60,drawdown:26,extra:'private'}));
  research.parallel={from:start,rows};
  research.shadow={...rows[0],netCents:-20};
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/closed net \$-0.20/);
  assert.match(text,/Agreement · 7 evaluated of 10 · 1\/2 · \$-0.20 \/ \$-0.60 \/ \$0.26/);
  assert.match(watch.performance(research),/No filter/);
  assert.doesNotMatch(text,/private/);
  assert.ok(text.indexOf('No filter')<1800);
  const fixed={net:-20,stress:-60,worst:-13};
  rows[0].paired={count:2,sizing:{excluded:0,groups:[{label:'All',average:3500,count:2,reduced:1,
    base:fixed,constant:fixed,adaptive:fixed,extra:'private'}]}};
  d.mode='paper';
  const richer=await desk.brainRead({},'research',remote);
  assert.match(richer,/1 smaller of 2 paired exits/);
  assert.doesNotMatch(richer,/private/);
  fixed.stress=25;
  assert.doesNotMatch(await desk.brainRead({},'research',remote),/Size comparison/);
  delete rows[0].paired;
  const row=rows[0];
  for(const change of [{wins:3},{stress:0},{evaluated:2},{entries:4},{id:'private'},{id:'control'},{net:null},{holding:true}]){
    rows[0]={...row,...change};
    assert.equal(watch.comparison(research),'Parallel study unavailable · check comparison records');
  }
  rows[0]={...row,exits:1,missing:1};
  assert.match(watch.comparison(research),/Trend · 7 evaluated of 10 · 1 unpriced · incomplete · cause unrecorded/);
  rows[0].gap='coverage';
  assert.match(watch.comparison(research),/quote gap over 150s/);
  const compact=require('../desk-evidence').compact;
  const long=await desk.brainRead({},'research',remote);
  const brief=compact(long+'\n'+'Extra detail\n'.repeat(160));
  assert.ok(brief.length<=1850);
  assert.match(brief,/Nine paper rules.*\nTrend · 1 unpriced · incomplete · quote gap over 150s/);
  assert.match(brief,/No filter · 1\/2/);
  assert.match(brief,/Trading → Research status/);
  assert.equal(compact('short'),'short');
  assert.doesNotMatch(brief,/private/);
  rows[0].gap='private';
  assert.doesNotMatch(watch.comparison(research),/private/);
  assert.match(watch.renewal({...research,autoRenew:true}),/unpriced hold blocks next week/);
  assert.ok(watch.concerns(d).includes('unpriced parallel history'));
});
test('HQ reads status once and only confirms the requested action after a matching successful response',async t=>{
  const calls=[];
  let result,err=null;
  t.mock.method(require('node:child_process'),'execFile',(_,args,opts,done)=>{
    calls.push(args.at(-1));
    done(err,JSON.stringify(result),'private');
  });
  const file=require.resolve('../desk'),original=require.cache[file];
  delete require.cache[file];
  t.after(()=>{require.cache[file]=original;});
  const api=require('../desk');
  const ask=q=>api.handle(q,'owner',{},text=>text,'hq');
  result={running:true,hardOff:false,desk:{mode:'paper',entriesEnabled:false,stopped:false,
    reader:'webull',readerStatus:'Pending paper read',research:{enabled:true,active:true}}};
  assert.equal(await ask('desk status'),'**Trading Desk:** '+await desk.brainRead({},'status',async()=>({ok:true,out:JSON.stringify(result)})));
  assert.deepEqual(calls,['status']);
  for(result of [{paused:true},{paused:false,entriesEnabled:false},{paused:true,entriesEnabled:true},{resumed:true,entriesEnabled:true}]){
    assert.match(await ask('pause desk'),/Unverified/);
  }
  result={paused:true,entriesEnabled:false};
  assert.match(await ask('pause desk'),/entries are \*\*off/);
  err=Error('private');
  assert.match(await ask('pause desk'),/Unverified/);
  assert.doesNotMatch(await ask('desk status'),/private|entries off/);
});
test('research separates stale quote clocks from coverage gaps without echoing untrusted fields',async()=>{
  const {d,research,remote}=fixture();
  Object.assign(d,{mode:'paper',stopped:false});
  const windows={graded:9,skipped:2,missingStart:2,missingEnd:1,pending:1,invalid:0,matched:{news:3,discussion:0,filings:2}};
  const cadence={samples:5,gaps:1,longestSeconds:155,ageSeconds:91,spanSeconds:350};
  research.feeds=[{symbol:'AAPL',windows,cadence},{symbol:'SPY',windows,cadence:{...cadence,ageSeconds:0}},
    {symbol:'QQQ',cadence:{samples:0,gaps:0,longestSeconds:0,ageSeconds:null,spanSeconds:0}},
    {symbol:'private',cadence,windows}];
  research.active=true;
  const run=()=>desk.brainRead({},'research',remote);
  const text=await run();
  assert.match(text,/AAPL 91s old, 1 gap over 150s/);
  assert.match(text,/QQQ no samples/);
  assert.match(text,/18 measured · 2 pending · missing first 4 \/ later 2/);
  assert.doesNotMatch(text,/private/);
  cadence.ageSeconds=150;
  assert.doesNotMatch(watch.concerns(d).join(' '),/quotes over/);
  cadence.ageSeconds=151;
  assert.ok(watch.concerns(d).includes('paper quotes over 150s old on AAPL'));
  d.stopped=true;
  assert.doesNotMatch(watch.concerns(d).join(' '),/quotes over/);
  d.stopped=false;
  research.active=false;
  assert.doesNotMatch(await run(),/151s old|QQQ no samples|quotes over/);
  research.active=true;
  windows.matched.news=5;
  cadence.ageSeconds='private';
  assert.doesNotMatch(await run(),/Source windows|private|AAPL .*old/);
  windows.matched.news=2;
  research.feeds.push({symbol:'AAPL',windows});
  assert.match(await run(),/Source windows · SPY · up to 7 days · 9 measured/);
  d.mode='live';
  assert.doesNotMatch(await run(),/Source windows|Paper quotes/);
});
test('HQ and Brain distinguish the account read from stock sampling while paper entries are off',async()=>{
  const {d,research}=fixture();
  Object.assign(d,{mode:'paper',version:'0.4.179',stopped:false,entriesEnabled:false,openVirtualPositions:0,readerStatus:'Pending paper read'});
  Object.assign(research,{active:true,feeds:[{symbol:'NVDA',evidence:{overdue:true}},{symbol:'private',evidence:{overdue:true}}]});
  const remote=async(_,op)=>{
    assert.equal(op,'status');
    return {ok:true,out:JSON.stringify({running:true,hardOff:false,desk:d})};
  };
  for(const view of ['status','research']){
    const text=await desk.brainRead({},view,remote);
    assert.match(text,/entries off/);
    assert.match(text,/Pending paper read.*Sandbox only.*Production API approval is not checked/);
    assert.match(text,/Stock checks active/);
    assert.doesNotMatch(text,/private/);
    if(view==='research')assert.match(text.slice(0,360),/Last sample over 20 min ago · NVDA/);
  }
  d.stopped=true;
  assert.doesNotMatch(await desk.brainRead({},'research',remote),/Stock checks active|over 20 min/);
});
test('invalid desk controls and unsanitized fields cannot imply a verified pause or zero positions',async()=>{
  for(const flag of [undefined,null,'false',0,{}]){
    const payload={running:true,desk:{mode:'private',version:'private',openVirtualPositions:'private',entriesEnabled:flag,stopped:flag}};
    const read=async()=>({ok:true,out:JSON.stringify(payload)});
    const text=await desk.brainRead({},'status',read);
    assert.match(text,/entries unknown/);
    assert.match(text,/Stop or hard-off unverified/);
    assert.doesNotMatch(text,/entries off|active|private|0 open/);
    Object.assign(payload,{report:true,positions:[],pendingOrders:[],recentFills:[],entriesEnabled:flag});
    assert.match(await desk.brainRead({},'report',read),/entries unknown/);
    payload.running=false;
    assert.match(await desk.brainRead({},'report',read),/Saved positions unknown/);
  }
});
test('running service does not override hard-off and a partial snapshot cannot claim a quiet desk',async()=>{
  const payload={running:true,hardOff:true,desk:{mode:'paper',stopped:false,entriesEnabled:true,openVirtualPositions:2}};
  const read=async()=>({ok:true,out:JSON.stringify(payload)});
  const text=await desk.brainRead({},'status',read);
  assert.match(text,/hard-off latched.*entries \*\*on\*\*.*2 open/);
  assert.doesNotMatch(text,/active/);
  payload.report=true;
  await assert.rejects(desk.brainRead({},'report',read),/Incomplete/);
});
test('expanded sessions, observation-only rollover and bounded SEC deadlines reach HQ',async()=>{
  const {research,remote,d}=fixture();
  Object.assign(research,{autoRenew:true,coreSeconds:180,gapPolicy:'observe',shadow:{missing:1},
    sessions:[{date:'2026-12-22',attempts:260,bothRecent:254,failed:1,gaps:0},
      {date:'2026-12-23',attempts:391,bothRecent:250,failed:1,gaps:0}]});
  assert.match(watch.renewal(research),/observations only next week if checks pass/);
  Object.assign(research,{observationOnly:true,autoRenew:false});
  Object.assign(d,{sec:'failed',secFailure:'timeout',secTiming:{last:start,due:start+900000,reading:false}});
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/254\/260/);
  assert.doesNotMatch(text,/250\/391/);
  assert.match(text,/every 3 min/);
  assert.match(text,/Weekly renewal off.*study entries locked/);
  assert.match(text,/request timed out.*last success .* ET.*check due .* ET/);
  assert.ok(watch.concerns(d).some(s=>s.includes('locked')));
  d.secFailure='dns';d.secTiming={last:'private',due:Number.MAX_SAFE_INTEGER,reading:true};
  assert.equal(watch.secReport(d,assert.fail),'failed · name lookup failed · checking now');
  research.renewal='failed';
  assert.match(watch.renewal(research),/safety checks blocked renewal.*locked/);
});
test('fresh SEC receipt supersedes an old AAPL streak but preserves the sample evidence',async()=>{
  const {remote,d,report}=fixture();
  report.sources.filings={checks:21,ok:17,misses:3};
  d.sec='fresh';
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/SEC filings · fresh .*last 3 AAPL samples/);
  assert.match(text,/Fresh SEC checks 17\/21/);
  assert.doesNotMatch(text,/Fresh SEC checks missed/);
  assert.match(text,/depth missed 3/);
  d.sec='failed';
  assert.match(await desk.brainRead({},'research',remote),/Fresh SEC checks missed 3/);
});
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
test('Brain and HQ report observed simulation evidence only and withhold inconsistent estimates',async()=>{
  const {remote,research,d}=fixture();
  d.entriesEnabled=false;
  assert.equal(watch.audit(research),'');
  research.audit={state:'collecting',days:0,closed:0,net:0,stress:0};
  assert.match(await desk.brainRead({},'status',remote),/need 6 days/);
  const valid={state:'sample',days:6,closed:9,net:500,stress:-125,selected:1,forward:-20,
    p05:-450,drawdown95:500,extra:'private'};
  research.audit=valid;
  const status=await desk.brainRead({},'status',remote);
  assert.match(status,/9 exits over 6 prior days.*5\.00.*-1\.25/);
  assert.doesNotMatch(status,/private|resamples/);
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/entries off/);
  assert.match(text,/1\/3 next days selected/);
  assert.match(text,/500 resamples.*-4\.50.*5\.00/);
  assert.doesNotMatch(text,/private/);
  for(const patch of [{state:'private'},{days:3},{selected:4},{closed:19},{p05:'private'},{stress:501},
    {selected:0},{drawdown95:-1},{days:null},{state:'incomplete'}]){
    research.audit={...valid,...patch};
    assert.equal(watch.audit(research,true),'Simulation history incomplete · estimates withheld');
  }
});
test('simulation distinguishes gaps from exits and never forwards raw desk fields',async()=>{
  const {remote,research,d}=fixture();
  assert.equal(watch.simulation(research),null);
  const shadow={checks:9,signals:5,entries:3,exits:2,stops:1,expired:2,missing:1,pending:false,
    holding:false,blocked:true,last:'private',netCents:12345};
  research.shadow=shadow;
  research.autoRenew=true;
  const text=await desk.brainRead({},'research',remote);
  assert.match(text,/Weekly renewal on · unpriced hold blocks next week/);
  assert.equal(watch.renewal({...research,autoRenew:false}),'Weekly renewal off');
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
  assert.match(first.text,/Unpriced simulation · total withheld/);
  assert.doesNotMatch(first.text,/0\.21/);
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
