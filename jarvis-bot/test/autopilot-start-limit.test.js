'use strict';
require('./isolate-home');
// Exact start-timing edges for autopilot: the 15-minute spacing, the rolling
// four-start day and queue reporting while agents are busy. Fake clock, in-memory
// state and a stub handle that only records commands. No real agents run.
const test=require('node:test');
const assert=require('node:assert/strict');
const pilot=require('../autopilot');
const night=require('../overnight');
const tasks=require('../tasks');
const owner={user:'1',channel:'hq',owner:true};
const ready='Fix code and verify.\nREADY FOR LOCAL CHECKS';
const SPACING=900000,DAY=86400000;

function fixture(){
  let time=1000,n=0;
  const state={tasks:{}},actions=[];
  const p=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},stop:()=>{},now:()=>time});
  const say=(s,o=owner)=>p.command(s,o);
  const enable=target=>{say('start autopilot for '+target);say('confirm autopilot');};
  // Plans become tasks in memory; approvals are only recorded.
  const handle=async(cmd,c)=>{
    actions.push(cmd);
    if(!cmd.startsWith('plan '))return;
    const id='T'+(++n);
    const t=state.tasks[id]={id,repo:c.pilot.repo,kind:'plan',profile:'owner',training:c.training,channel:c.channel,
      status:'planned',plan:ready,request:c.pilot.goal};
    c.register(t);
    t.workflow=require('../project-flow').propose(t);
  };
  const tick=(o={})=>p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:()=>{},handle,...o});
  const plans=()=>actions.filter(a=>a.startsWith('plan '));
  return {p,state,actions,plans,say,enable,tick,at:ms=>{time=ms;},now:()=>time};
}
const slot=ms=>'<t:'+Math.ceil(ms/1000)+':R>';

test('default limits stay at four starts and twelve paid attempts with overnight slots off',()=>{
  assert.deepEqual(night.normal,{starts:4,calls:12});
  const f=fixture();
  f.enable('hub and x3');
  assert.equal(f.state.autopilot.overnight,undefined);
  const q=f.say('Show my autopilot queue');
  assert.match(q,/0\/4 starts in 24h/);
  assert.match(q,/0\/12 paid attempts in 24h/);
  assert.doesNotMatch(q,/extra slots/);
  assert.equal(f.say('Show my autopilot queue',{...owner,owner:false}),null);
  assert.equal(f.say('Why is Hub stuck?',{...owner,owner:false}),null);
});

test('a fresh start waits exactly 15:00 after the previous start',async()=>{
  const f=fixture();
  f.enable('hub and x3');
  const t0=f.now();
  await f.tick();
  assert.equal(f.plans().length,1);
  assert.match(f.plans()[0],/^plan x3 /);
  assert.deepEqual(f.state.autopilot.starts,[t0]);

  f.at(t0+SPACING-1); // 14:59.999
  assert.match(f.say('Why is Hub stuck?'),/Waiting for the next start slot/);
  assert.match(f.say('Show my autopilot queue'),new RegExp('1/4 starts in 24h[\\s\\S]*Fresh starts allowed '+slot(t0+SPACING)));
  const before=JSON.stringify(f.state);
  await f.tick();
  assert.equal(f.plans().length,1);
  assert.equal(JSON.stringify(f.state),before);

  f.at(t0+SPACING); // 15:00
  assert.doesNotMatch(f.say('Why is Hub stuck?'),/start slot/);
  assert.doesNotMatch(f.say('Show my autopilot queue'),/Fresh starts allowed/);
  await f.tick();
  assert.equal(f.plans().length,2);
  assert.match(f.plans()[1],/^plan hub /);
  assert.deepEqual(f.state.autopilot.starts,[t0,t0+SPACING]);
});

test('the fifth start in a rolling day waits until the oldest start is exactly 24 hours old',async()=>{
  const f=fixture();
  f.enable('hub and x3 and retro and bridges');
  const t0=f.now();
  for(let i=0;i<4;i++){
    f.at(t0+i*SPACING);
    await f.tick();
    assert.equal(f.plans().length,i+1);
  }
  assert.deepEqual(f.state.autopilot.starts,[0,1,2,3].map(i=>t0+i*SPACING));
  // Free the first goal so a fifth start is otherwise allowed.
  const first=f.state.autopilot.jobs.x3;
  assert.match(f.plans()[0],/^plan x3 /);
  f.state.tasks[first.task].merged=true;

  for(const at of [t0+3*SPACING+SPACING,t0+DAY/2,t0+DAY-1]){
    f.at(at);
    assert.match(f.say('Show my autopilot queue'),new RegExp('4/4 starts in 24h[\\s\\S]*Fresh starts allowed '+slot(t0+DAY)));
    assert.match(f.say('Why is X3 stuck?'),/Waiting for the next start slot/);
    const before=JSON.stringify(f.state);
    await f.tick();
    assert.equal(f.plans().length,4);
    assert.equal(JSON.stringify(f.state),before);
  }
  // The count survives a restart from the saved state.
  const restarted=pilot.create({projects:tasks._test.PROJECTS,state:structuredClone(f.state),
    save:()=>{},now:()=>t0+DAY-1});
  assert.match(restarted.command('Show my autopilot queue',owner),/4\/4 starts in 24h/);

  f.at(t0+DAY);
  assert.match(f.say('Show my autopilot queue'),/3\/4 starts in 24h/);
  assert.doesNotMatch(f.say('Show my autopilot queue'),/Fresh starts allowed/);
  await f.tick();
  assert.equal(f.plans().length,5);
  assert.match(f.plans()[4],/^plan x3 /);
  assert.deepEqual(f.state.autopilot.starts,[1,2,3].map(i=>t0+i*SPACING).concat(t0+DAY));
});

test('busy agents block an otherwise allowed start and the queue still reports it without launching',async()=>{
  const f=fixture();
  f.enable('hub and x3');
  const t0=f.now();
  await f.tick();
  f.at(t0+SPACING);
  const before=JSON.stringify(f.state),done=f.actions.length;
  for(const busy of [{agentsReady:()=>false},{idle:()=>false}]){
    await f.tick(busy);
    assert.equal(f.actions.length,done);
    assert.equal(JSON.stringify(f.state),before);
    const q=f.say('Show my autopilot queue');
    assert.match(q,/1\/4 starts in 24h/);
    assert.match(q,/0\/12 paid attempts in 24h/);
    assert.match(q,/1\. hub · plan and check · 0\/3 cycles used/);
    assert.match(q,/x3 · plan needs review/); // the stub approve leaves the plan unchecked
    assert.doesNotMatch(q,/Fresh starts allowed/);
    assert.equal(JSON.stringify(f.state),before);
  }
  // Same state, agents free: the start was otherwise allowed.
  await f.tick();
  assert.match(f.plans()[1],/^plan hub /);
});
