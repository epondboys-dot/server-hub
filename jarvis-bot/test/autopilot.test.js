'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'pilot-'));
process.env.HOME=process.env.USERPROFILE=home;
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
const pilot=require('../autopilot');
const tasks=require('../tasks');
const owner={user:'1',channel:'hq',owner:true};
const ready='Fix code and verify.\nREADY FOR LOCAL CHECKS';
function fixture() {
  let time=1000,n=0;
  const state={tasks:{}},actions=[],reports=[],stops=[];
  const p=pilot.create({projects:tasks._test.PROJECTS,state,save:()=>{},stop:j=>stops.push(j.name),now:()=>time});
  const say=(s,o=owner)=>p.command(s,o);
  const enable=target=>{say('start autopilot for '+target);say('confirm autopilot');};
  const tick=(overrides={})=>p.tick({channel:'hq',owners:['1'],idle:()=>true,notify:text=>reports.push(text),
    handle:async(cmd,c)=>{
      actions.push(cmd);
      if(cmd.startsWith('approve')) {state.tasks[c.pilot.task].status='done';return;}
      const id='T'+(++n);
      const t=state.tasks[id]={id,repo:c.pilot.repo,kind:'plan',profile:'owner',training:c.training,channel:c.channel,
        status:'planned',plan:ready,request:c.pilot.goal};
      c.register(t);
      t.workflow=require('../project-flow').propose(t);
    },...overrides});
  return {p,state,actions,reports,stops,say,enable,tick,advance:(ms=900001)=>{time+=ms;}};
}

test('standing approval is explicit, scoped and short lived',async()=>{
  const f=fixture();
  assert.equal(f.say('keep working on x3'),null);
  assert.equal(f.say('start autopilot for all',{...owner,owner:false}),null);
  assert.match(f.say('Keep working on X3 automatically: fix scheduling'),/fix scheduling/);
  for(const o of [{user:'2'},{channel:'other'}]) assert.match(f.say('confirm autopilot',{...owner,...o}),/No current/);
  f.advance();
  assert.match(f.say('confirm autopilot'),/No current/);
  await f.tick();
  assert.equal(f.actions.length,0);
});

test('all projects rotate with X3 first, only scoped copies run, daily cap survives restarts',async()=>{
  const f=fixture(); f.enable('all');
  await f.tick({owners:[]}); await f.tick({idle:()=>false}); await f.tick({channel:'other'});
  assert.equal(f.actions.length,0);
  for(let i=0;i<5;i++){await f.tick(); f.advance();}
  assert.equal(f.reports.length,4);
  assert.match(f.actions[0],/^plan x3 /);
  assert.deepEqual(f.actions.filter(x=>x.startsWith('approve')),['approve T1','approve T2','approve T3']);
  assert.equal(f.state.tasks.T4.status,'planned');
  f.advance(86400000);
  for(let i=0;i<4;i++){await f.tick(); f.advance();}
  assert.equal(f.reports.length,8);
  assert.equal(f.actions.length,11);
  const restored=pilot.create({projects:tasks._test.PROJECTS,state:JSON.parse(JSON.stringify(f.state)),save:()=>{},now:()=>95000000});
  assert.match(restored.summary(),/x3 · waiting for merge/);
});

test('existing work, cooldown, merge gate and per-project limit',async()=>{
  const f=fixture(); f.enable('x3');
  const other=f.state.tasks.T20={id:'T20',repo:'x3-discord-admin-ai',status:'planned'};
  await f.tick(); assert.equal(f.actions.length,0);
  other.dismissed=true;
  for(let i=1;i<=3;i++){
    await f.tick(); f.advance(); await f.tick();
    assert.equal(f.reports.length,i);
    f.state.tasks['T'+i].merged=true;
  }
  await f.tick(); assert.equal(f.reports.length,3);
  assert.match(f.p.summary(),/cycle limit/);
  f.advance(8*86400000);assert.match(f.p.summary(),/expired/);
});

test('pause cancels an in-flight cycle and no second cycle starts',async()=>{
  const f=fixture(); f.enable('x3');
  await f.tick({handle:async(cmd,ctx)=>{
    await f.tick();
    f.say('stop autopilot');
    assert.equal(ctx.allowed(),false);
  }});
  f.advance();await f.tick();
  assert.deepEqual(f.stops,['x3']);
  assert.equal(f.actions.length,0);
  assert.match(f.p.summary(),/paused by owner/);
});

test('no automatic installation, cross-project approval or retry for missing tools',async()=>{
  const f=fixture();f.enable('retro: Run Firefox');
  await f.tick();
  assert.equal(f.actions.length,1);
  const t=f.state.tasks.T1;
  const job=f.state.autopilot.jobs.retro;
  assert.equal(pilot.eligible(job,t),false);
  t.workflow={checks:['unit','build','browser'],installFirefox:false};
  assert.equal(pilot.eligible(job,t),true);
  assert.equal(pilot.eligible(job,{...t,repo:'bridges-app'}),false);
  assert.equal(pilot.eligible(job,{...t,plan:'NEEDS OWNER\n'+ready}),false);
  await pilot.repair({checkResults:[{status:'failed',reason:'missing prerequisite'}]},
    {allowed:()=>true,fix:assert.fail,save:assert.fail});
});

test('a saved active cycle requires review on restart',async()=>{
  const f=fixture(); f.enable('x3');
  let snapshot;
  await f.tick({handle:async()=>{snapshot=structuredClone(f.state);}});
  const restored=pilot.create({projects:tasks._test.PROJECTS,state:snapshot,save:()=>{},now:()=>999999});
  assert.match(restored.summary(),/interrupted/);
});

test('a planning-only goal requires manual approval even with a ready marker',async()=>{
  const f=fixture(); f.enable('x3: plan only');
  await f.tick();
  assert.equal(f.actions.length,1);
  assert.match(f.p.summary(),/plan needs review/);
});

test('an empty test report cannot verify an unattended X3 change',async()=>{
  const f=fixture(); f.enable('x3');
  await f.tick();
  const task=f.state.tasks.T1;
  await require('../project-flow').verify(task,async()=>'',()=>{});
  assert.equal(task.checkResults[0].status,'unverified');
});

test('real Git copy, broken change, one repair and full Hub retest with a stand-in agent',async()=>{
  const repo=path.join(home,'projects','server-hub');
  const remote=path.join(home,'origin');
  fs.mkdirSync(path.join(repo,'jarvis-bot'),{recursive:true});
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:'pipe'}).trim();
  git('init','--bare',remote);
  git('init','-b','main');
  git('remote','add','origin',remote);
  fs.writeFileSync(path.join(repo,'jarvis-bot','sample.test.js'),"require('node:assert').equal(require('./value'), 1)");
  fs.writeFileSync(path.join(repo,'jarvis-bot','value.js'),'module.exports=1');
  git('add','.');
  git('-c','user.name=Test','-c','user.email=test@localhost','commit','-m','base');
  git('push','origin','main');
  const calls=[],reports=[];
  tasks._test.hooks.runAuto=async({cwd,prompt,write})=>{
    calls.push(prompt);
    if(!write) return {agent:'codex',out:ready};
    fs.writeFileSync(path.join(cwd,'jarvis-bot','value.js'),calls.length===2?'module.exports=2':'module.exports=1;');
    return {agent:'codex',out:'Changed: value'};
  };
  const p=tasks.autopilot;
  p.command('start autopilot for hub',owner);
  p.command('confirm autopilot',owner);
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  const t=tasks._test.state().tasks.T1;
  assert.equal(t?.status,'done',JSON.stringify([reports,t?.error]));
  assert.equal(calls.length,3);
  assert.match(calls[2],/Jarvis tests failed/);
  assert.equal(t.repair.before[0].status,'failed');
  assert.equal(t.checkResults[0].status,'passed');
  assert.match(reports[0],/waiting for merge/);
  assert.equal(t.training,'off');
  assert.equal(git('status','--porcelain'),'');
  assert.equal(git('ls-remote','--heads','origin').split('\n').length,1);
  assert.equal(git('rev-list','--count','main..jarvis/T1'),'2');
  t.merged=true;
  tasks._test.state().autopilot.starts=[];
  fs.writeFileSync(path.join(repo,'owner.txt'),'unfinished');
  await tasks.backgroundWork({},'hq',['1'],text=>reports.push(text));
  assert.match(reports[1],/local changes/);
  assert.equal(calls.length,3);
});
