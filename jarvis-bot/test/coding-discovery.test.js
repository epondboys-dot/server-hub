'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {discover}=require('../coding-discovery');
const wp=require('../workplace');
const ids=Array.from({length:50},(_,i)=>'T'+i);
const reserved=task=>require('../model-bakeoff').heldOut({meta:{task}});
const file='src/lobby/game.js';
const rows=ids.filter(id=>!reserved(id)).slice(0,8).map((id,n)=>({
  job:'build',project:'retro',id,input:'fix the lobby',reference:{files:[file]},
  practice:{repo:'retro-game-platform',before:'a'.repeat(40),after:String(n).repeat(40)}
}));
const exercise=()=>({file});
test('recurring edits require separate tasks and revisions and bounded read-only inspection',()=>{
  const find=all=>discover(all,{},exercise,0);
  assert.equal(find(rows).scope,file);
  for(const row of [{...rows[2],contextOnly:true},{...rows[2],id:ids.find(reserved)},
    {...rows[2],practice:rows[0].practice},{...rows[2],project:'hub'},{...rows[2],id:rows[0].id},
    {...rows[2],input:'[masked]'}])assert.equal(find([...rows.slice(0,2),row]),null);
  let calls=0;
  assert.equal(discover(rows,{},()=>{calls++;throw Error();},0),null);
  assert.equal(calls,6);
  for(const f of ['../bad.js','src/lobby/','src/secrets.js','src/x3.js','src/bridges.js']){
    assert.equal(discover(rows.map(l=>({...l,reference:{files:[f]}})),{},assert.fail,0),null);
  }
  assert.equal(discover(rows,{existing:{status:'paused',project:'retro',scope:'src/'}},assert.fail,0),null);
});
test('proposals wait for approval, recheck withdrawal and respect a 30-day decline',async()=>{
  let now=0;
  const state=path.join(fs.mkdtempSync(path.join(os.homedir(),'discovery-')),'agents.json');
  const open=()=>wp.create({file:state,exerciseOf:exercise,now:()=>now,ask:assert.fail});
  const w=open(),lessons=rows.slice(0,3),opts={discover:true};
  const [a]=await w.propose(lessons,opts);
  assert.equal(a.status,'proposed');
  assert.equal(a.scope,file);
  assert.equal(a.tutoring,undefined);
  assert.equal(w.set(a.id,'shadow',lessons.slice(1)).status,'collecting');
  assert.equal(w.summary(lessons.slice(1),[]).agents[0].status,'collecting');
  w.set(a.id,'declined');
  assert.deepEqual(await open().propose(lessons,opts),[]);
  now=31*86400000;
  const next=open();
  assert.equal((await next.propose(lessons,opts))[0].id,a.id);
  assert.equal(next.set(a.id,'shadow',lessons).status,'shadow');
  assert.deepEqual(await next.propose(lessons,opts),[]);
  assert.equal(next.summary(lessons,[]).agents[0].ready,false);
});
