'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {read,lines}=require('../desk-discovery');
const {brainRead}=require('../desk');
const {compact}=require('../desk-evidence');
const {snapshot}=require('../research-panel');
function sample(now=Date.now()){
  const lane=latest=>({state:'recent',at:now-60000,screened:3000,qualified:90,queue:60,
    measured:4,missing:1,pending:2,attempts:10,skips:3,latest,checked:now-50000,
    input:'Missing observations',secret:'private',books:{last:'observing',watch:latest,
      latest:null,measured:1,missing:1,days:1,distinct:2,attempts:5,skips:2,ask:998877}});
  return {running:true,hardOff:false,desk:{mode:'paper',stopped:false,entriesEnabled:false,
    stockSource:'webull',reader:'webull',research:{active:true,enabled:true,cryptoActive:true,
      weekUntil:now+60000,observationOnly:true},discovery:{version:1,allowed:true,
      stocks:lane('TEST'),crypto:lane('ALT-USD')}}};
}
test('recovery requires measured windows and gap causes must account for every miss',()=>{
  const j=sample(),r=j.desk.discovery.stocks;
  r.recovered=2;r.gapCounts={'missing minute':1};
  assert.equal(read(j)[0].recovered,2);
  assert.equal(read(j)[0].causes,'missing minute ×1');
  r.recovered=5;
  for(const counts of [{private:1},{'missing minute':2},{'invalid close':0},[]]){
    r.gapCounts=counts;
    assert.equal(read(j)[0].causes,undefined);
    assert.equal(read(j)[0].recovered,undefined);
  }
});
test('scheduled observations stay separate from paper locks and malformed comparisons stay hidden',async()=>{
  const j=sample(),s=j.desk.research;
  const ids=Object.keys(require('../desk-research').ruleNames);
  const base={version:1,latest:Date.now()-60000,measured:2,pending:1,missing:0,
    rows:ids.map(id=>({id,eligible:2,selected:id==='control'?2:1,positive:1,
      stress:id==='control'?20:25,baseline:20,secret:'private'}))};
  s.ruleObservations=base;
  const panel=snapshot(j),remote=async()=>({ok:true,out:JSON.stringify(j)});
  assert.equal(panel.observations.rows.length,9);
  assert.equal(panel.observations.rows[0].delta,5);
  assert.equal(panel.rules.length,0);
  assert.doesNotMatch(JSON.stringify(panel),/private/);
  for(const command of ['status','research'])
    assert.match(await brainRead({},command,remote),/Nine rules · observations only · 2 complete · 1 pending/);
  for(const patch of [{id:'other'},{baseline:5},{eligible:3},{stress:Infinity},{selected:3},{positive:3}]){
    s.ruleObservations=structuredClone(base);
    Object.assign(s.ruleObservations.rows[0],patch);
    assert.equal(snapshot(j).observations,null);
  }
  s.ruleObservations={...base,missing:1};
  assert.ok(snapshot(j).observations.rows.every(r=>r.stress===undefined));
  assert.match(await brainRead({},'status',remote),/scores withheld/);
  j.hardOff=true;
  assert.equal(snapshot(j).observations.state,'Paused or unverified');
});
test('HQ and the phone distinguish pending inputs, absent opening range and specific grading gaps',async()=>{
  const j=sample(),s=j.desk.research;
  const latest=Date.now()-60000;
  const ids=Object.keys(require('../desk-research').ruleNames);
  const base={version:1,latest,measured:0,pending:1,missing:0,gaps:{},nextGrade:latest+19*60000,
    rows:ids.map(id=>({id,eligible:0,selected:0,inProgress:+(id!=='breakout')}))};
  s.ruleObservations=base;
  const remote=async()=>({ok:true,out:JSON.stringify(j)});
  assert.match(await brainRead({},'research',remote),/8\/9 with pending inputs · first grade in ~18m/);
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
  const source=html.slice(html.indexOf('function renderLab()'),html.indexOf('async function loadLab()'));
  const render=()=>{
    const text=[],element=(_tag,value)=>{text.push(value);return {style:{},append(){}};};
    const target={append(){},replaceChildren(){},scrollTop:0};
    new Function('labData','labPage','$','element',source+';renderLab()')(snapshot(j),'Rules',()=>target,element);
    return text.join(' ');
  };
  assert.match(render(),/8 of 9 rules.*Trend Collecting.*Opening breakout Opening window only/);
  s.ruleObservations={...base,missing:2,gaps:{end:1,coverage:1}};
  assert.match(render(),/No exit quote 1 incomplete.*Quote gap over 150s 1 incomplete.*Trend Withheld/);
  assert.match(await brainRead({},'status',remote),/scores withheld · No exit quote ×1, Quote gap over 150s ×1/);
  for(const patch of [{gaps:{private:2}},{gaps:{wide:1}},{nextGrade:latest+1},{nextGrade:'private'},
      {rows:base.rows.map(r=>({...r,inProgress:2}))},{rows:base.rows.map(r=>({...r,inProgress:0}))}]){
    s.ruleObservations={...base,missing:2,gaps:{end:2},...patch};
    const o=snapshot(j).observations;
    assert.equal(o.ready,undefined);assert.equal(o.missing,2);
    assert.doesNotMatch(render(),/private|NaN|undefined|pending with inputs/);
  }
});
test('HQ and phone separate session eligibility from weekly results and reject inconsistent counts',async()=>{
  const j=sample(),ids=Object.keys(require('../desk-research').ruleNames);
  const date=new Date().toISOString().slice(0,10);
  const l=j.desk.research.ruleObservations={version:1,latest:Date.now(),measured:2,pending:0,missing:1,
    gaps:{coverage:1},nextGrade:null,rows:ids.map(id=>({id,eligible:id==='breakout'?1:2,selected:id==='control'?2:1,inProgress:0})),
    session:{date,measured:1,pending:0,missing:0,rows:ids.map(id=>({id,eligible:+(id!=='breakout'),
      selected:+(id==='control'),inProgress:0,private:'never copy'}))}};
  const remote=async()=>({ok:true,out:JSON.stringify(j)});
  const line=await brainRead({},'research',remote);
  assert.match(line,/8\/9 graded with inputs.*awaiting Opening breakout/);
  const data=snapshot(j);
  assert.equal(data.observations.session.covered,8);
  assert.doesNotMatch(JSON.stringify(data),/never copy/);
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
  const source=html.slice(html.indexOf('function renderLab()'),html.indexOf('async function loadLab()'));
  const text=[],element=(_tag,value)=>{text.push(value);return {style:{},append(){}};};
  new Function('labData','labPage','$','element',source+';renderLab()')(data,'Rules',()=>({append(){},replaceChildren(){}}),element);
  assert.match(text.join(' '),/Graded inputs 8\/9 rules.*Opening breakout No graded inputs/);
  const clean=l.session;
  for(const change of [{date:'2000-01-01'},{measured:3},{pending:1},{rows:[]},
    {rows:clean.rows.map(r=>({...r,selected:2}))},{rows:clean.rows.map(r=>({...r,id:'private'}))}]){
    l.session={...clean,...change};
    const o=snapshot(j).observations;
    assert.equal(o.session,undefined);assert.equal(o.missing,1);
  }
});
test('owner status, research and tiles distinguish observed pairs from paper entries',async()=>{
  const j=sample(),remote=async()=>({ok:true,out:JSON.stringify(j)});
  for(const kind of ['status','research']){
    const text=await brainRead({},kind,remote);
    const reply=compact(text+'\n'+'x'.repeat(2000));
    assert.ok(reply.length<=1850);assert.match(reply,/observations only/);
    assert.match(reply,/TEST 0m ago/);assert.match(reply,/ALT-USD/);
    assert.match(reply,/bid\/ask 1 pairs \/ 1 gaps/);
    assert.doesNotMatch(reply,/998877|private/);
    if(kind==='research')assert.match(reply,/study entries locked/);
  }
  const panel=snapshot(j);
  assert.equal(panel.discovery[0].books.watch,'TEST');
  assert.doesNotMatch(JSON.stringify(panel),/998877|private/);
  delete j.desk.discovery;
  assert.deepEqual(lines(j),[]);
  assert.deepEqual(snapshot(j).discovery,[]);
});
test('bounded recovery notes distinguish an attempted check from a successful quote',()=>{
  const j=sample(),s=j.desk.research,lane=j.desk.discovery.stocks;
  s.pulse=['AAPL','SPY','QQQ'].map(symbol=>({symbol,state:'unavailable',recheck:45}));
  const evidence=require('../desk-evidence');
  assert.match(evidence.pulseLine(j),/0\/3 advancing .*AAPL recheck in 45s/);
  s.pulse[0].recheck=61;
  assert.equal(snapshot(j).pulse[0].recheck,undefined);
  lane.retrying=1;lane.gap={symbol:'TEST',reason:'late bars',extra:'private'};
  assert.match(lines(j)[1],/TEST late bars.*1 rechecking/);
  lane.retrying=3;lane.gap.reason='private';
  assert.doesNotMatch(lines(j).join(' '),/private|rechecking/);
  j.hardOff=true;assert.equal(evidence.pulseLine(j),'');
});
test('paper director shows the last study, withholds unmatched estimates and filters untrusted fields',()=>{
  const j=sample(),b=j.desk.discovery.stocks.books;
  b.director={latest:{category:'mention',reason:'positive',choice:'five',count:13,days:3,names:4,raw:'private'},
    open:true,finished:1,five:0,fifteen:0,cash:1,unknown:1,score:{total:0,baseline:-70,drawdown:0}};
  const view=()=>snapshot(j).discovery[0].books.director;
  assert.equal(view().score,undefined);
  assert.match(lines(j)[1],/last study 5 min \(positive stress test\)/);
  b.missing=0;b.distinct=1;
  b.comparison=['five','fifteen','adaptive'].map(key=>({key,wins:0,samples:1,net:-30,stress:-70,drawdown:70}));
  assert.deepEqual(view().score,{total:0,delta:70,drawdown:0});
  assert.doesNotMatch(JSON.stringify(view()),/private/);
  b.director.score.baseline=10;
  assert.equal(view().score,undefined);
  b.director.latest.reason='private';
  assert.equal(view(),undefined);
  assert.doesNotMatch(lines(j).join(' '),/private/);
});
test('mobile rule comparisons keep the same cohort, ignore extra fields and withhold malformed outcomes',()=>{
  const j=sample(),b=j.desk.discovery.stocks.books;
  b.missing=0;b.distinct=1;
  b.comparison=['five','fifteen','adaptive'].map(key=>({key,wins:0,samples:1,net:-30,stress:-70,drawdown:70}));
  b.variants=['protect','rebound','attention'].map((key,i)=>({key,total:1,eligible:1,samples:1,short:+(i===0),
    net:-30,stress:-70,wins:0,drawdown:70,baseline:-70,extra:'private'}));
  const view=()=>snapshot(j).discovery[0].books.variants;
  assert.equal(view().length,3);
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
  const source=html.slice(html.indexOf('function renderLab()'),html.indexOf('async function loadLab()'));
  const text=[],element=(_tag,value)=>{text.push(value);return {style:{},append(){}};};
  const target={append(){},replaceChildren(){},scrollTop:8};
  new Function('labData','labPage','$','element',source+';renderLab()')(snapshot(j),'Rules',()=>target,element);
  assert.match(text.join(' '),/Extend gains.*0 bp vs matched 15 min.*Prior mentions/);
  assert.doesNotMatch(text.join(' '),/private|NaN/);
  for(const patch of [{key:'private'},{eligible:0},{short:0},{total:2},{baseline:50},{drawdown:1},{wins:2}]){
    const old=b.variants[0];b.variants[0]={...old,...patch};assert.deepEqual(view(),[]);b.variants[0]=old;
  }
  b.missing=1;assert.equal(view(),undefined);
});
test('only bounded fields reach the owner and malformed evidence fails per market',()=>{
  for(const patch of [{latest:'@everyone'},{input:'private'},{queue:73},{measured:-1},{attempts:3},
      {checked:Date.now()+60000},{state:'private'},{books:{last:'private'}},{skips:11},{missing:500}]){
    const j=sample();Object.assign(j.desk.discovery.stocks,patch);
    assert.deepEqual(read(j)[0],{label:'Stocks',state:'unavailable'});
    assert.equal(read(j)[1].latest,'ALT-USD');
  }
  const j=sample();j.desk.discovery.crypto.books.watch='TEST';
  assert.equal(read(j)[1].state,'unavailable');
  j.desk.mode='live';assert.deepEqual(lines(j),[]);
});
test('stale scans, quiet sampling, closed markets and pauses are distinct',()=>{
  const now=Date.now(),j=sample(now);
  assert.equal(read(j,now+18*60000)[0].state,'check sampling');
  assert.equal(read(j,now+40*60000)[1].state,'old scan');
  j.desk.research.active=false;
  assert.equal(read(j,now)[0].state,'between sessions');
  assert.equal(read(j,now)[1].state,'recent scan');
  j.desk.discovery.allowed=false;
  assert.ok(read(j,now).every(r=>r.state==='paused'));
  j.desk.discovery.allowed=true;j.hardOff=true;
  assert.ok(read(j,now).every(r=>r.state==='paused'));
});
test('mobile research tiles show both markets and preserve safety details',()=>{
  const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
  const source=html.slice(html.indexOf('function renderLab()'),html.indexOf('async function loadLab()'));
  const text=[],element=(_tag,value)=>{text.push(value);return {style:{},append(){}};};
  const target={append(){},replaceChildren(){},scrollTop:17};
  new Function('labData','labPage','$','element',source+';renderLab()')(snapshot(sample()),'Quotes',()=>target,element);
  assert.match(text.join(' '),/Beyond the watchlist.*TEST.*ALT-USD.*Safety checks/);
  assert.doesNotMatch(text.join(' '),/private|998877/);
  assert.equal(target.scrollTop,17);
});
test('long coverage reports keep both scanner rows and the locked rule visible',()=>{
  const rules=Array.from({length:9},(_,i)=>'Rule '+i+' · 4 evaluated of 5 · '+(i===8?'1 unpriced':'0/1'));
  const reply=compact([...lines(sample()),'History '.repeat(300),'Parallel paper tests since Monday',...rules].join('\n'));
  assert.match(reply,/Stocks.*\nCrypto.*\nNine paper rules.*\nRule 8 · 1 unpriced/);
  assert.ok(reply.length<=1850);
});
test('withhold incomplete pairs and reject inconsistent or unbounded research estimates',()=>{
  const j=sample(),b=j.desk.discovery.crypto.books;
  b.comparison=['five','fifteen','adaptive'].map(key=>({key,wins:0,samples:1,
    net:-30,stress:-70,drawdown:70,url:'private'}));
  const results=()=>read(j)[1].books.comparison;
  assert.deepEqual(results(),[]);
  b.missing=0;b.distinct=1;
  assert.equal(results().length,3);
  assert.doesNotMatch(JSON.stringify(results()),/private/);
  for(const patch of [{samples:2},{key:'private'},{wins:2},{net:NaN},{stress:0},{drawdown:10},{drawdown:1e7}]){
    const original=b.comparison[0];b.comparison[0]={...original,...patch};
    assert.deepEqual(results(),[]);b.comparison[0]=original;
  }
});
