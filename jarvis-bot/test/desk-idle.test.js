'use strict';
require('./isolate-home');
const test=require('node:test'), assert=require('node:assert/strict');
const desk=require('../desk');
const ids='trend pullback breakout vwap reversion news adaptive agreement control'.split(' ');
function fixture(){
  const idle={holding:false,pending:false};
  const research={busy:false,shadow:{...idle,missing:1,blocked:true},parallel:{rows:ids.map(id=>({id,...idle}))}};
  const flags={running:true,hardOff:false,savedStop:false,mode:'paper'};
  const state={version:'0.4.190',mode:'paper',entriesEnabled:true,stopped:false,pendingOrderCount:0};
  const report={...flags,...state,report:true,accountVerified:true,positions:[],pendingOrders:[],valuationMissing:false,lossLatched:false};
  const status={...flags,desk:{...state,openVirtualPositions:0,research}};
  const read=async(_,cmd)=>({ok:true,out:JSON.stringify({report,status}[cmd])});
  return {report,status,read,research};
}
test('historical gap is not an open hold, but any active study or pending signal vetoes a restart',async()=>{
  const {read,research}=fixture();
  assert.equal(await desk.restartBlocker({},read),null);
  for(const row of [research.shadow,...research.parallel.rows]){
    for(const key of ['holding','pending']){
      row[key]=true;
      assert.match(await desk.restartBlocker({},read),/Wait for idle/);
      const text=await desk.brainRead({},'status',read);
      assert.match(text,key==='pending'?/1 pending/:/1 holding/);
      row[key]=false;
    }
  }
});
test('a restart needs two matching complete paper readings and an idle schedule',async()=>{
  for(const edit of [
    f=>{delete f.report.accountVerified;},f=>{f.report.accountVerified=false;},
    f=>{f.report.pendingOrderCount=1;},f=>{delete f.report.pendingOrderCount;},
    f=>{f.status.desk.pendingOrderCount=1;},f=>{delete f.status.desk.pendingOrderCount;},
    f=>{f.report.pendingOrders=[{}];},f=>{f.report.positions=[{}];},f=>{f.report.lossLatched=true;},
    f=>{delete f.report.valuationMissing;},f=>{f.status.desk.openVirtualPositions=1;},
    f=>{f.status.savedStop=true;},f=>{f.report.hardOff=true;},f=>{f.status.desk.mode='live';},
    f=>{f.status.desk.version='0.4.100';},f=>{f.status.desk.entriesEnabled=false;},
    f=>{delete f.research.shadow;},f=>{delete f.research.parallel;},f=>{f.research.busy=true;},
    f=>{f.research.parallel.rows[8].id='trend';},f=>{delete f.research.parallel.rows[3].holding;},
    f=>{f.research.parallel.rows.pop();},f=>{f.research.shadow.unavailable=true;}
  ]){
    const f=fixture();edit(f);
    assert.ok(await desk.restartBlocker({},f.read),String(edit));
  }
  for(const read of [async()=>{throw Error('private');},async()=>({ok:true,out:'private'})])
    assert.match(await desk.restartBlocker({},read),/^Desk restart withheld\.[^]*retrying\.$/);
});
test('a legacy desk can upgrade but maintenance needs two saved entry readings and clear loss checks',async()=>{
  const f=fixture(),d=f.status.desk;
  const check=async()=> (await desk.checkIdle({},f.read,{paused:true})).idle;
  f.report.entriesEnabled=d.entriesEnabled=false;
  assert.equal(await desk.restartBlocker({},f.read),null);
  assert.equal(await check(),null);
  f.report.version=d.version='0.4.191';
  assert.ok(await desk.restartBlocker({},f.read));
  f.report.entriesArmed=d.entriesArmed=d.lossLatched=false;
  assert.equal(await check(),true);
  d.lossLatched=true;
  assert.equal(await check(),null);
  d.lossLatched=false;
  d.entriesArmed=true;
  assert.equal(await check(),null);
  f.report.entriesArmed=true;
  assert.equal(await check(),false);
  assert.match(await desk.restartBlocker({},f.read),/remain armed/);
  f.report.recentFills=[];
  assert.match(await desk.brainRead({},'report',f.read),/still armed/);
});
test('a newer Stop request supersedes a restart check in flight',async()=>{
  const f=fixture();
  const result=desk.restartBlocker({},f.read);
  desk.preview('stop','owner','hq');
  assert.ok(await result);
  assert.ok(desk.consume('stop','owner','hq'));
});
