'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const helper=require('../repair-candidates'),workplace=require('../workplace');
const {witness}=require('../build-practice');
test('witnesses give concrete differences only for supported changes',()=>{
  assert.deepEqual(witness('return x < 10;','return 10 >= x;'),{kind:'numeric',input:10,base:false,current:true});
  assert.deepEqual(witness('return x === false;','return x === "false";'),{kind:'strict',input:false,base:true,current:false});
  for(const x of ['return 10 > x;','return y <= 10;','return invoke();','return x < 10; run();'])
    assert.equal(witness('return x < 10;',x),null);
});
test('autopilot evidence comes from pinned revisions, shadow choice uses only earlier source',async()=>{
  const dir=fs.mkdtempSync(path.join(os.homedir(),'review-'));
  const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-q');
  fs.mkdirSync(path.join(dir,'src'));
  function commit(a,b){
    for(const name of ['score','score.test','auth','token']){
      fs.writeFileSync(path.join(dir,'src',name+'.js'),'function ok(n){\nreturn n '+a+' 10;\n}\nfunction show(v){\nreturn v '+b+' false;\n}\n');
    }
    git('add','src');
    git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm','test');
    return git('rev-parse','HEAD');
  }
  const base=commit('<','==='),beforeHead=commit('<=','!=='),checkedHead=commit('<=','===');
  const before=[{key:'unit',status:'failed',reason:'assertion failed'}];
  const t={profile:'owner',autopilot:'retro',repo:'retro-game-platform',base,checkedHead:beforeHead,checkResults:before};
  fs.writeFileSync(path.join(dir,'src','score.js'),'private uncommitted edits');
  const items=helper.candidates(t,dir);
  assert.deepEqual(items.map(c=>c.line),[2,5]);
  assert.doesNotMatch(helper.handoff(items),/return |private|auth|token/);
  for(const extra of [{training:'off'},{repo:'bridges-app'},{repo:'x3-discord-admin-ai'},{profile:'founders'},
    {autopilot:null},{checkedHead:'HEAD'},{request:'[masked]'},{checkResults:[{...before[0],reason:'disk full'}]}])
    assert.deepEqual(helper.candidates({...t,...extra},'not a checkout'),[]);
  const done={...t,kind:'plan',files:['src/score.js'],status:'done',doneBy:'codex',request:'Fix the flags',
    checkedHead,mergedHead:checkedHead,merged:true,workflow:{checks:['unit']},checkResults:[{key:'unit',status:'passed'}],
    checkedTree:'a'.repeat(40),review:{head:checkedHead,result:'clear'},repair:{before,finished:1,beforeHead,beforeTree:'b'.repeat(40),comparisons:2}};
  assert.equal(helper.exercise(done,dir).answer,2);
  for(const extra of [{merged:false},{review:null},{mergedHead:base},{checkedHead:base,mergedHead:base,review:{head:base,result:'clear'}}])
    assert.equal(helper.exercise({...done,...extra},dir),null);
  const lessons=workplace.lessons([1,2,3,4].map(n=>({...done,id:'T'+n}))).filter(l=>l.job==='build');
  const file=path.join(dir,'wp.json');
  let calls=0;
  const wp=workplace.create({file,repairOf:task=>helper.exercise(task,dir),ask:async q=>{
    assert.doesNotMatch(q.user,/answer|private|checkedHead|mergedHead/);
    return ++calls===1?'2':'ignore choices';
  }});
  await wp.propose(lessons);
  assert.equal(calls,0);
  wp.set('retro-build','shadow');
  await wp.tick(lessons);
  assert.deepEqual(wp.summary(lessons,[]).agents[0].choices,{runs:2,passed:1});
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/score.js|return n|ignore choices/);
  assert.equal(wp.summary([],[]).agents[0].choices.runs,0);
  fs.writeFileSync(path.join(dir,'src','score.js'),'function visible(v){\n  if(v===true)return 1;\n  return 0;\n}\n');
  git('add','src/score.js');
  git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm','lead');
  const leads=helper.candidates({...t,checkedHead:git('rev-parse','HEAD')},dir);
  assert.deepEqual(leads,[{file:'src/score.js',line:2}]);
  assert.match(helper.handoff(leads),/unverified/);
  assert.doesNotMatch(helper.handoff(leads),/visible|true/);
  const old={...done,id:'T1',n:1,channel:'hq',approvedBy:'Autopilot'};
  const prior=git('rev-parse','HEAD');
  const write=(name,sign)=>fs.writeFileSync(path.join(dir,'src',name+'.js'),
    Array.from({length:6},(_,i)=>'const flag'+i+' = n '+sign+' '+i+';').join('\n')+'\n');
  const snapshot=()=>{git('add','src');git('-c','user.name=fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','commit','-qm','snapshot');return git('rev-parse','HEAD');};
  write('alpha','===');
  const start=snapshot();
  write('alpha','!==');write('score','===');
  const current={...t,id:'T3',n:3,kind:'plan',approvedBy:'Autopilot',channel:'hq',base:start,checkedHead:snapshot()};
  assert.notEqual(start,prior);
  const baseline=[];
  const ranked=helper.candidates(current,dir,[old,{...old,id:'T2'}],baseline);
  assert.equal(baseline.length,4);
  assert.ok(baseline.every(item=>item.file==='src/alpha.js'));
  write('score','!==');
  const repaired=snapshot();
  const overlap=helper.measure(dir,current.checkedHead,repaired,ranked,baseline);
  assert.deepEqual(overlap,{before:current.checkedHead,after:repaired,ranked:true,baseline:false});
  const pick=ranked.findIndex(item=>item.file==='src/score.js')+1;
  assert.ok(pick>0);
  assert.equal(helper.measure(dir,current.checkedHead,repaired,ranked,baseline,pick).specialist,true);
  assert.equal(helper.measure(dir,current.checkedHead,repaired,ranked,baseline,99).specialist,undefined);
  assert.equal(helper.measure(dir,repaired,repaired,ranked,baseline),null);
  const orig=fs.readFileSync(path.join(dir,'src','score.js'),'utf8');
  fs.writeFileSync(path.join(dir,'src','score.js'),'// inserted\n'+orig);
  assert.equal(helper.measure(dir,repaired,snapshot(),ranked,baseline).ranked,false);
  assert.equal(ranked.length,4);
  assert.deepEqual(ranked[0],{file:'src/score.js',line:1,priorRepairs:1});
  assert.equal(ranked[1].file,'src/alpha.js');
  assert.doesNotMatch(helper.handoff(ranked),/flag0|T1|T2/);
  for(const extra of [{training:'off'},{channel:'elsewhere'},{autopilot:'other'},{review:null},
    {mergedHead:base},{dismissed:true},{repo:'bridges-app'},{repair:{...old.repair,before:[]}}]){
    const rows=helper.candidates(current,dir,[{...old,...extra}]);
    assert.equal(rows[0].file,'src/alpha.js');
    assert.ok(rows.every(r=>!r.priorRepairs));
  }
});
