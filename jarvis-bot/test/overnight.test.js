'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../autopilot');
const hq={owner:true,ownerHQ:true,user:'1',channel:'hq'};
const preview='autopilot overnight',confirm='confirm '+preview;
const evening='2026-12-23T18:30:00-05:00';
function fixture(start=evening){
  const state={tasks:{}},run=[],projects={hub:'server-hub',crease:'the-crease',x3:'x3'};
  const f={state,at:Date.parse(start),persist:true,run};
  f.restart=()=>{f.p=create({state,projects,now:()=>f.at,save:()=>f.persist,stop:()=>{}});};
  f.restart();
  f.say=(text,who=hq)=>f.p.command(text,who);
  f.enable=name=>{
    assert.match(f.say('start autopilot for '+name+': Add regression tests'),/confirm autopilot/);
    assert.match(f.say('confirm autopilot'),/enabled/);
  };
  f.enable('hub');
  f.a=state.autopilot;
  f.a.starts=Array(4).fill(f.at-3600000);
  f.a.calls=Array(12).fill(f.at-3600000);
  f.boost=()=>{
    assert.match(f.say(preview),/8 starts and 20/);
    assert.match(f.say(confirm),/enabled/);
  };
  f.tick=(work=()=>{})=>f.p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:async()=>{},
    handle:async(_,c)=>{
      run.push(c.pilot.name);
      const id='T'+run.length;
      c.register(state.tasks[id]={id,status:'planning'});
      work(id);
    }});
  return f;
}

test('extra slots bypass a blocked priority project, keep spacing and charge every launch',async()=>{
  const f=fixture();
  f.enable('x3');
  f.enable('Crease on the Mac');
  f.a.jobs.hub.count=1;
  f.a.calls.length=5;
  await f.tick();
  assert.deepEqual(f.run,[]);
  f.boost();
  f.restart();
  assert.match(f.say('autopilot queue'),/4\/8 starts.*\n.*5\/20 paid.*\n1\. crease/s);
  await f.tick(id=>f.p.reserve(id));
  assert.deepEqual(f.run,['crease']);
  f.at+=14*60000;
  await f.tick();
  assert.equal(f.run.length,1);
  f.at+=60000;
  f.a.calls=Array(19).fill(f.at);
  assert.equal(f.p.reserveTeacher(()=>true),null);
  let reason;
  await f.tick(id=>{
    f.p.reserve(id);
    try{f.p.reserve(id);}catch(e){reason=e.message;}
  });
  assert.match(reason,/budget exhausted/);
  assert.equal(f.a.calls.length,20);
  assert.deepEqual(f.run,['crease','hub']);
  f.at+=3600000;
  await f.tick();
  assert.equal(f.run.length,2);
  assert.equal(f.a.starts.length,6);
});
test('exact HQ owner confirmation expires and rejects changed or replaced goals',async()=>{
  const f=fixture();
  assert.equal(f.say(preview,{...hq,owner:false}),null);
  assert.match(f.say(preview,{...hq,ownerHQ:false}),/Discord/);
  assert.match(f.say(confirm),/fresh/);
  f.say(preview);
  for(const x of [{channel:'other'},{user:'2'},{ownerHQ:false}])
    assert.doesNotMatch(f.say(confirm,{...hq,...x}),/enabled/);
  f.at+=300000;
  assert.match(f.say(confirm),/fresh/);
  f.say(preview);
  f.enable('hub');
  assert.match(f.say(confirm),/fresh/);
  f.boost();
  f.enable('hub');
  await f.tick();
  assert.deepEqual(f.run,[]);
});
test('draft publishing and nonisolated Crease cannot use the trial',()=>{
  const f=fixture();
  f.enable('hub with draft PRs');
  f.enable('crease');
  assert.match(f.say(preview),/No eligible/);
});
test('restores caps at 8 Eastern through seasonal clock changes and retains usage',async()=>{
  for(const [from,to] of [[evening,'2026-12-24T13:00Z'],['2026-03-07T23:00Z','2026-03-08T12:00Z'],
    ['2026-10-31T22:00Z','2026-11-01T13:00Z'],['2026-07-03T09:00Z','2026-07-03T12:00Z']]){
    const f=fixture(from);
    f.boost();
    assert.equal(f.a.overnight.until,Date.parse(to));
    f.at=Date.parse(to)-1;
    assert.match(f.say(preview),/No extension/);
    f.at++;
    f.restart();
    assert.match(f.say('autopilot queue'),/4\/4 starts.*12\/12 paid/s);
    assert.match(f.say(preview),/available from/);
    await f.tick();
    assert.deepEqual(f.run,[]);
  }
});
test('eight starts is a hard ceiling even when paid attempts remain',async()=>{
  const f=fixture();
  f.boost();
  f.a.starts=Array(8).fill(f.at-3600000);
  await f.tick();
  assert.equal(f.run.length,0);
});
test('no extra work on cancellation, custom limits, failed saves or altered expiry',async()=>{
  for(const cmd of ['pause autopilot','stop autopilot overnight']){
    const f=fixture();
    f.boost();
    f.say(cmd);
    assert.equal(f.a.overnight,undefined);
    assert.equal(f.a.calls.length,12);
  }
  for(const limit of ['0','invalid','8','24']){
    const f=fixture();
    f.p.configureBudget(limit);
    assert.match(f.say(preview),/unavailable/);
  }
  const f=fixture();
  f.persist=false;
  f.say(preview);
  assert.match(f.say(confirm),/Normal limits retained/);
  assert.equal(f.a.overnight,undefined);
  f.persist=true;
  f.boost();
  f.a.overnight.until++;
  await f.tick();
  assert.equal(f.a.starts.length,4);
  f.a.overnight.until--;
  f.persist=false;
  await f.tick();
  assert.deepEqual(f.run,[]);
  assert.match(f.a.jobs.hub.paused,/review required/);
});
