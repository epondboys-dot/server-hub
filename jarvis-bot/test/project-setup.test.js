'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {inspect}=require('../project-setup');
const pilot=require('../autopilot');
const owner={user:'1',channel:'hq',owner:true};

test('setup reports only fixed labels for inaccessible or missing local prerequisites',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'private-project-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const dir=path.join(home,'repo');
  const opts={dir,home,python:process.execPath};
  assert.deepEqual(inspect('x3',opts),[{label:'project checkout',missing:true}]);
  fs.mkdirSync(dir);
  assert.deepEqual(inspect('x3',{...opts,beforeBuild:true}),[]);
  assert.deepEqual(inspect('x3',opts),[{label:'X3 tests',missing:true}]);
  assert.deepEqual(inspect('retro',opts).map(r=>r.label),['Retro test helper','Vite','Playwright']);
  fs.mkdirSync(path.join(dir,'tests'));
  assert.deepEqual(inspect('x3',opts),[]);
  fs.writeFileSync(path.join(dir,'jarvis-bot'),'private');
  assert.deepEqual(inspect('hub',opts),[{label:'Hub test directory',missing:false}]);
  assert.deepEqual(inspect('trading',opts),[]);
});

test('setup warnings surface before approval and on the queue, with morning alerts only for live editing goals',()=>{
  const state={tasks:{}},projects={x3:'gym',trading:'desk'};
  let missing=true;
  const p=pilot.create({state,projects,save:()=>{},setup:name=>{
    assert.equal(name,'x3');
    return missing?[{label:'X3 Python',missing:true}]:[];
  }});
  const say=text=>p.command(text,owner);
  assert.equal(p.command('project health',{...owner,owner:false}),null);
  assert.match(say('project health'),/X3 Python missing/);
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  assert.match(say('start autopilot for x3'),/X3 Python missing/);
  say('confirm autopilot');
  const snapshot=structuredClone(state);
  for(const q of ['How is X3 doing?','autopilot queue','project health'])assert.match(say(q),/X3 Python missing/);
  assert.match(p.projectReport('hq',{alerts:true}),/X3 Python missing/);
  assert.equal(p.projectReport('other',{alerts:true}),'');
  assert.deepEqual(state,snapshot);
  missing=false;
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  missing=true;
  say('pause autopilot');
  assert.equal(p.projectReport('hq',{alerts:true}),'');
  assert.doesNotMatch(say('start autopilot for x3: plan only'),/X3 Python/);
});

test('active goal progress includes only its own prevention tips',()=>{
  const state={tasks:{}},projects={x3:'gym'};
  const p=pilot.create({state,projects,save:()=>{}});
  p.command('start autopilot for x3',owner);
  p.command('confirm autopilot',owner);
  for(let n=1;n<=4;n++){
    const id='T'+n;
    state.tasks[id]={n,id,repo:'gym',channel:'hq',profile:'owner',kind:'plan',status:'done',
      finished:new Date().toISOString(),autopilot:n<=2?state.autopilot.jobs.x3.key:'old',
      approvedBy:'Autopilot',workflow:{checks:['x3']},checkResults:[
        {key:'x3',status:'passed',retry:n<=2?'database busy':'port in use'}]};
  }
  const response=p.command('How is X3 doing?',owner);
  assert.match(response,/Prevention .*database busy/);
  assert.doesNotMatch(response,/port in use/);
});
