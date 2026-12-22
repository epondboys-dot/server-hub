'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guard-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,...require('../security-station').create(dir)};
}
test('scheduled work cannot borrow owner repair, install or desk permissions',t=>{
  const s=setup(t);
  for(const [route,action] of [['nightlyHub','desk'],['nightlyHub','repaircodex'],['nightlyPA','installupdate'],
    ['paRead','restart'],['deskRead','resume'],['schedule','trade'],['paWorker','tools secret'],['__proto__','secret']]){
    assert.throws(()=>s.allow(route,action),/blocked/);
  }
  assert.equal(s.allow('nightlyHub','hub tools'),'hub tools');
  assert.throws(()=>require('../desk').remote({},'start',1),/blocked/);
  assert.match(s.report(),/last 50\): 8/);
  assert.doesNotMatch(fs.readFileSync(path.join(s.dir,'blocks.json'),'utf8'),/secret|__proto__/);
});
test('scheduled reports stay private and cannot cross project boundaries',async t=>{
  const s=setup(t),staff='1'.repeat(18),owner='2'.repeat(18),company='3'.repeat(18);
  const registry=new Map([[owner,{profile:'x3-owner'}],[company,{profile:'bridges-founders',commands:['status']}]]);
  let publicRoom=false,wrongGuild=false;
  const opts={staff,registry,fetch:async id=>({id,guildId:wrongGuild&&id===staff?'other':'x',
    guild:{roles:{everyone:{}}},permissionsFor:()=>({has:()=>publicRoom}),isTextBased:()=>true})};
  for(const [kind,id] of [['staff',staff],['x3',owner],['founders',company]])assert.equal((await s.destination(kind,id,opts)).id,id);
  await assert.rejects(s.destination('x3',company,opts));
  await assert.rejects(s.destination('founders',owner,opts));
  wrongGuild=true;
  await assert.rejects(s.destination('staff',staff,opts));
  publicRoom=true;
  await assert.rejects(s.destination('founders',company,opts));
  await assert.rejects(s.destination('x3',owner,opts));
});
test('research panel distinguishes paper quote and bar evidence',async()=>{
  const feeds=[{symbol:'SPY',evidence:{lastAt:1700000000000,checks:4,barsRecent:3,depthRecent:0,depth:'unknown',bars:'recent',halt:'unavailable'}}];
  const out=await require('../desk').brainRead({},'research',async()=>({ok:true,out:JSON.stringify({running:true,desk:{research:{feeds}}})}));
  assert.match(out,/SPY .*depth unknown 0\/4 .*bars recent 3\/4 .*halt feed missing/);
});
test('Security Station job line shows allowlisted schedule labels only',()=>{
  const {jobsLine}=require('../security-station');
  assert.equal(jobsLine(['Update check','X3 brief','Update check']),'Scheduled jobs needing attention: 2 · Update check, X3 brief');
  assert.equal(jobsLine([]),'Scheduled jobs needing attention: none');
  assert.equal(jobsLine(undefined),'Scheduled jobs needing attention: none');
  const line=jobsLine(['token=abc','posted to 123456789012345678','Morning report · 2026-12-14 failed',{toString:()=>'X3 brief'},'X3 drift']);
  assert.equal(line,'Scheduled jobs needing attention: 1 · X3 drift');
  assert.doesNotMatch(line,/token|\d{17}|failed|2026/);
});
