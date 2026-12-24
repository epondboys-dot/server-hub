'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const watch=require('../desk-research'),{snapshot}=require('../research-panel');
const {brainRead}=require('../desk');
test('cost comparison reconciles the paired subset and rejects inconsistent or unpriced records',()=>{
  const j=sample(),s=j.desk.research,r=s.parallel.rows[0];
  r.paired={count:2,gross:20,base:-20,stress:-60,grossWins:2,costFlips:1,text:'private'};
  const panel=()=>snapshot(j).rules[0].costs;
  assert.deepEqual(panel(),{count:2,gross:20,base:-20,grossWins:2,flips:1});
  assert.match(watch.comparison(s),/Paired exits · 2 of 18 .*1 of 2 gross wins erased/);
  const good=r.paired;
  for(const patch of [{grossWins:3},{costFlips:-1},{count:3},{gross:-30},{base:1},{stress:-59},{costFlips:0}]){
    r.paired={...good,...patch};assert.equal(panel(),null);
  }
  r.paired={count:1,gross:4,base:-16,stress:-36,grossWins:1,costFlips:1};
  assert.equal(panel().base,-16);
  r.missing=1;
  assert.equal(watch.costs(r),null);
});
test('source diagnoses are bounded by actual misses and never relay arbitrary labels',()=>{
  const j=sample(),s=j.desk.research;
  s.report.newsIssues={throttled:2,items:1};
  s.expandedStudy={measured:32,pending:2,missing:1,scores:['private']};
  assert.match(snapshot(j).diagnostics.join(' '),/throttled ×2, items ×1.*32 measured.*estimates withheld/);
  for(const newsIssues of [{private:1},{items:4},{network:-1},{timeout:'private'}]){
    s.report.newsIssues=newsIssues;s.expandedStudy.pending=4;
    assert.deepEqual(snapshot(j).diagnostics,[]);
  }
});
test('HQ and Brain show consecutive book checks separately from the account and historical gaps',async()=>{
  const j=sample(),s=j.desk.research;
  j.desk.readerStatus='Pending paper read';
  s.pulse=[{symbol:'AAPL',state:'advancing',age:90,interval:150,extra:'private'},
    {symbol:'SPY',state:'repeat',age:75},{symbol:'QQQ',state:'checking'}];
  const remote=async()=>({ok:true,out:JSON.stringify(j)});
  for(const kind of ['status','research']){
    const text=await brainRead({},kind,remote);
    const reply=require('../desk-evidence').compact(text);
    assert.match(reply,/Pending paper read/);
    assert.match(reply,/1\/3 advancing · AAPL 90s old · SPY repeat · QQQ checking/);
    assert.doesNotMatch(reply,/private/);
  }
  const p=snapshot(j);
  assert.equal(p.pulse[0].interval,150);
  assert.equal(p.quotes[0].state,'gap');
  assert.doesNotMatch(JSON.stringify(p),/private/);
  for(const fields of [{age:91},{interval:151},{interval:0},{age:'90'},{state:'private'},{symbol:'SPY'}]){
    const copy=structuredClone(j);
    Object.assign(copy.desk.research.pulse[0],fields);
    assert.deepEqual(snapshot(copy).pulse,[]);
  }
  j.hardOff=true;assert.deepEqual(snapshot(j).pulse,[]);
  j.hardOff=false;s.active=false;assert.deepEqual(snapshot(j).pulse,[]);
  s.active=true;s.pulse.pop();assert.deepEqual(snapshot(j).pulse,[]);
});
function sample(){
  const ids=Object.keys(watch.ruleNames),symbols=['AAPL','SPY','QQQ'];
  const start=Date.parse('2026-12-21T22:35Z');
  const research={weekUntil:start+604800000,enabled:true,cryptoActive:true,active:true,halts:true,selfTest:{passed:true},
    report:{sources:{news:{checks:6,ok:3,misses:0}},validation:{news:{streak:3,at:start+1000}}},
    continuity:{live:symbols.map(symbol=>({symbol,state:'gap',samples:11,age:1,longest:162,rechecks:2})),
      sessions:['2026-12-22','2026-12-21'].map(date=>({date,checks:symbols.map(symbol=>({symbol,state:'covered',longest:60}))})),covered:2},
    feeds:[],parallel:{from:start,rows:ids.map(id=>({id,checks:10,evaluated:7,signals:3,entries:2,exits:2,stops:0,expired:1,
      missing:0,pending:false,holding:false,blocked:false,wins:1,net:-20,stress:-60,drawdown:26}))},
    standings:{state:'observed',from:start,before:Date.parse('2026-12-30T00:00Z'),windows:2,minDays:6,minExits:10,
      rows:ids.map((id,i)=>({id,days:6,exits:10,missing:0,drawdown:10,net:100,stress:i===8?10:30,rank:i===8?null:1,delta:i===8?null:20})),
      paired:ids.slice(0,8).map(id=>({id,state:'observed',days:6,exits:10,baseline:10,delta:20,withoutBest:12,ahead:4,behind:2}))}};
  return {running:true,hardOff:false,desk:{mode:'paper',reader:'webull',stockSource:'webull',stopped:false,research}};
}

test('gap detail requires matching timing and survives session close without forwarding server strings',()=>{
  const j=sample(),s=j.desk.research,c=s.continuity;
  const detail={gapCount:2,spacingMs:120000,ageMs:42000,detail:'private'};
  Object.assign(c.live[0],detail);
  Object.assign(c.sessions[0].checks[0],detail,{state:'gap',longest:162});
  c.covered=1;
  const p=snapshot(j);
  assert.match(p.quotes[0].detail,/120s between quote times \+ 42s quote age/);
  assert.equal(p.sessions[0].checks[0].detail,p.quotes[0].detail);
  assert.doesNotMatch(JSON.stringify(p),/private/);
  for(const patch of [{spacingMs:121001},{ageMs:-1},{gapCount:11},{ageMs:'42000'}]){
    Object.assign(c.live[0],detail,patch);
    assert.equal(snapshot(j).quotes[0].detail,undefined);
    assert.equal(snapshot(j).quotes[0].state,'gap');
  }
});
test('one paper status read provides the panel and preserves the plain-text reader',async()=>{
  const j=sample(),calls=[];
  const read=async(_,kind)=>{calls.push(kind);return {ok:true,out:JSON.stringify(j)};};
  const {text,panel}=await brainRead({},'research',read,true);
  assert.deepEqual(calls,['status']);
  assert.equal(await brainRead({},'research',read),text);
  assert.equal(panel.rules.length,9);
  assert.equal(panel.matched.length,8);
  assert.equal(panel.matched[0].withoutBest,12);
  assert.equal(panel.quotes.length,3);
  assert.equal(panel.sessions.length,2);
  assert.match(panel.investigation,/AAPL 2\/3/);
  assert.equal(panel.validation[0].streak,3);
  j.desk.stopped=true;
  assert.deepEqual(snapshot(j).quotes,[]);
  assert.equal(snapshot(j).investigation,'');
  j.desk.mode='live';
  assert.equal(snapshot(j),null);
});

test('malformed sessions, rules, counters and non-public fields never reach the tiles',()=>{
  const j=sample(),s=j.desk.research;
  s.continuity.sessions[0].date='2026-02-31';
  s.continuity.live[0].rechecks=4;
  s.report.sources.news.checks=2;
  s.report.sources.private={ok:2,checks:3,misses:1};
  s.parallel.rows[1].id='private';
  s.standings.paired[1].delta=999;
  Object.assign(s,{private:'private',url:'https://private.invalid'});
  const p=snapshot(j);
  for(const k of ['quotes','sessions','matched','rules','sources','validation'])assert.deepEqual(p[k],[]);
  assert.doesNotMatch(JSON.stringify(p),/private/);
});

test('rechecks remain visible after a relapse and cannot transfer to another week',()=>{
  const j=sample(),s=j.desk.research;
  s.observationOnly=true;
  Object.assign(s.report.sources.news,{misses:1,checks:7});
  s.report.validation.news.streak=0;
  const p=snapshot(j);
  assert.match(p.alerts.join(' '),/entries locked/);
  assert.match(p.alerts.join(' '),/News 0\/3/);
  s.weekUntil+=604800000;
  assert.deepEqual(snapshot(j).validation,[]);
  s.active=false;
  assert.deepEqual(snapshot(j).quotes,[]);
  assert.equal(snapshot(j).sessions.length,2);
});

test('known study limits explain locks without displaying arbitrary server messages',()=>{
  const j=sample(),s=j.desk.research;
  for(const [key,label] of [['dailyCount','Daily example limit'],['dailyLoss','Daily loss limit'],['studyLoss','Study loss limit'],['private','Locked']]){
    Object.assign(s.parallel.rows[0],{blocked:true,blockReason:key});
    assert.equal(snapshot(j).rules[0].state,label);
    assert.ok(watch.comparison(s).includes(label));
    assert.doesNotMatch(watch.comparison(s),/private/);
  }
});

test('a coverage lock shows only a measured interval and allowlisted detection state',()=>{
  const j=sample(),s=j.desk.research,r=s.parallel.rows[0];
  Object.assign(r,{exits:1,missing:1,blocked:true,gap:'coverage',gapSeconds:151,gapState:'checking'});
  s.shadow={...r};
  const panel=snapshot(j);
  assert.match(panel.stockGap,/quote gap 151s .*at detection request in flight/);
  assert.equal(panel.rules[0].gap,panel.stockGap);
  assert.equal(panel.rules[0].stress,null);
  assert.match(watch.comparison(s),/at detection request in flight/);
  for(const gapState of ['private','__proto__',null,{}]){
    r.gapState=gapState;
    assert.equal(snapshot(j).rules[0].gap,'quote gap 151s (limit 150s)');
  }
  delete r.gap;
  assert.equal(snapshot(j).rules[0].gap,'cause unrecorded');
  s.shadow.missing=2;
  assert.equal(snapshot(j).stockGap,'');
});
test('three timely intervals end the alert without removing original gap evidence or missing prices',()=>{
  const j=sample(),s=j.desk.research;
  for(const r of s.continuity.live)r.rechecks=3;
  s.observationOnly=true;
  const p=snapshot(j);
  assert.equal(p.investigation,'');
  assert.match(p.alerts.join(' '),/entries locked/);
  assert.ok(p.quotes.every(r=>r.state==='gap'&&r.rechecks===3));
  Object.assign(s.continuity.live[0],{state:'stale',age:151,rechecks:null});
  assert.match(snapshot(j).alerts.join(' '),/150s old on AAPL/);
});

test('unpriced examples suppress money and a missing comparator withholds all matched deltas',()=>{
  const j=sample(),s=j.desk.research;
  Object.assign(s.parallel.rows[0],{exits:1,missing:1,blocked:true});
  s.standings.rows.at(-1).missing=1;
  for(const r of s.standings.rows)Object.assign(r,{rank:null,delta:null});
  for(const r of s.standings.paired)Object.assign(r,{state:'gap',days:0,exits:0,baseline:0});
  const p=snapshot(j);
  assert.equal(p.rules[0].stress,null);
  assert.equal(p.matched.length,8);
  assert.ok(p.matched.every(r=>r.state==='gap'&&!('delta' in r)));
});
