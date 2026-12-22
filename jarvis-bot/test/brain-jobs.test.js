'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {create,clock}=require('../brain-jobs');
const {report,indexStatus}=require('../brain-status');
function temp(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-jobs-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  return home;
}
test('Eastern jobs claim once across restart, concurrent ticks and the repeated fall hour',async t=>{
  const dir=temp(t),cfg={X3_STAFF_REMINDER_TIME:'01:30'};
  const slot=clock(new Date('2026-11-01T05:30Z'));
  assert.deepEqual(slot,{day:'2026-11-01',weekday:'Sun',hm:'01:30'});
  const jobs=create(dir,cfg);
  let complete,calls=0;
  const pending=jobs.run('staff',slot,()=>new Promise(resolve=>{complete=resolve;calls++;}));
  await jobs.run('staff',slot,()=>calls++);
  assert.match(jobs.report().join('\n'),/01:30 · .*running/);
  const restored=create(dir,cfg);
  assert.match(restored.report().join('\n'),/completion unknown/);
  await restored.run('staff',clock(new Date('2026-11-01T06:30Z')),()=>calls++);
  assert.equal(calls,1);
  complete();await pending;
  assert.match(restored.report().join('\n'),/01:30 · .*complete/);
  await restored.run('staff',clock(new Date('2026-11-02T06:30Z')),()=>calls++);
  assert.equal(calls,2);
});
test('invalid, disabled and damaged schedules cannot dispatch, failures do not replay or expose errors',async t=>{
  const dir=temp(t),logs=[];
  const jobs=create(dir,{X3_HELPERS:'off',AUTO_UPDATE:'off',BRIEFING_TIME:'25:67'},m=>logs.push(m));
  const slot={day:'2026-12-14',weekday:'Mon',hm:'09:00'};
  let calls=0;
  for(const [key,hm] of [['staff','17:00'],['update','03:15'],['morning','25:67']])
    await jobs.run(key,{...slot,hm},()=>calls++);
  await jobs.run('founders',{...slot,weekday:'Sun'},()=>calls++);
  assert.equal(calls,0);
  await jobs.run('founders',slot,()=>{calls++;throw Error('private');});
  await jobs.run('founders',slot,()=>calls++);
  fs.writeFileSync(path.join(dir,'backup.json'),'private');
  await jobs.run('backup',{...slot,hm:'02:00'},()=>calls++);
  assert.equal(calls,1);
  const text=jobs.report().join('\n');
  assert.match(text,/invalid schedule/);
  assert.match(text,/09:00 · .*failed/);
  assert.match(text,/record unavailable/);
  assert.doesNotMatch(text+logs.join(' '),/private/);
});
test('only an unclaimed morning report can recover in the first fifteen minutes',async t=>{
  const dir=temp(t),cfg={BRIEFING_TIME:'07:30',UPDATE_TIME:'07:30',X3_STAFF_REMINDER_TIME:'07:30',BRIDGES_DIGEST:'Mon 07:30'};
  const jobs=create(dir,cfg);
  const at=hm=>({day:'2026-12-14',hm,weekday:'Mon'});
  const ran=[];
  for(const k of ['morning','update','staff','founders']){
    await jobs.run(k,at('07:29'),()=>ran.push(k));
    if(k!=='morning')await jobs.run(k,at('07:31'),()=>ran.push(k));
  }
  const now=Date.parse('2026-12-14T12:40Z');
  assert.match(jobs.report(now).join('\n'),/Morning report.*catch-up window open/);
  assert.doesNotMatch(jobs.issues(now).join('\n'),/Morning report/);
  assert.match(jobs.issues(now).join('\n'),/Update check.*no attempt/);
  await jobs.run('morning',at('07:45'),()=>ran.push('morning'));
  await create(dir,cfg).run('morning',at('07:45'),()=>ran.push('again'));
  assert.deepEqual(ran,['morning']);
  const missed=create(temp(t),cfg);
  await missed.run('morning',at('07:46'),()=>ran.push('late'));
  assert.match(missed.issues(Date.parse('2026-12-14T12:46Z')).join('\n'),/Morning report.*no attempt/);
  assert.equal(ran.length,1);
});

test('failed, started, damaged and future morning records never trigger a duplicate post',async t=>{
  const now=Date.parse('2026-12-14T12:40Z');
  for(const [day,state,issue] of [['2026-12-14','failed','failed'],['2026-12-14','started','completion unknown'],
    ['2026-12-14','partial','partial'],['2026-12-15','complete','future'],['2026-02-31','complete','unavailable']]){
    const dir=temp(t),jobs=create(dir,{},()=>{});
    fs.writeFileSync(path.join(dir,'morning.json'),JSON.stringify({day,state}));
    let calls=0;
    await jobs.run('morning',clock(now),()=>calls++);
    assert.equal(calls,0);
    assert.ok(jobs.issues(now).find(line=>line.startsWith('Morning report')).includes(issue));
  }
});

test('polling flags missed readings without reporting a service outage',()=>{
  const {healthStatus}=require('../brain-status'),now=Date.parse('2026-12-15T00:00Z');
  assert.match(healthStatus({},null,now,1501),/no reading/);
  assert.match(healthStatus({},null,now,100),/awaiting/);
  assert.equal(healthStatus({HEALTH_CHECKS:'off'},null,now,2000),'off');
  assert.match(healthStatus({},{at:'2026-12-14T23:34Z'},now),/overdue/);
  assert.doesNotMatch(healthStatus({},{at:'2026-12-14T23:55Z'},now),/overdue/);
});

test('brain report restricts launchd output, distinguishes scheduled jobs and reports stale search',async t=>{
  const home=temp(t),cfg={},jobs=create(home,cfg);
  const read=async name=>name==='x3-bot'?null:'private\n state = '+(name==='jarvis-learn'?'not running':'running')+'\n last exit code = 1';
  const tasks={autopilot:{summary:()=>'',budget:()=>'unused'}};
  const message=await report({cfg,home,jobs,read,tasks,version:'123456789'});
  assert.match(message,/jarvis-learn · loaded, idle · last exit 1/);
  assert.match(message,/ollama · running/);
  assert.match(message,/x3-bot · unverified/);
  assert.doesNotMatch(message,/private/);
  const file=path.join(home,'index.sqlite');
  const db=new (require('node:sqlite').DatabaseSync)(file);
  db.exec("CREATE TABLE chunks (id); CREATE TABLE meta (key,value); INSERT INTO meta VALUES ('learnedAt','2026-12-10T12:00:00Z')");
  db.close();
  assert.match(indexStatus(file,Date.parse('2026-12-14T12:00Z')),/96h ago · over 36h old/);
});
test('Security Station attention list carries fixed job labels only, never dates, states or record text',async t=>{
  const dir=temp(t),logs=[];
  const jobs=create(dir,{HUB_KNOWLEDGE_CHECK:'off',SOFTWARE_UPDATES:'off',X3_STAFF_REMINDER:'off',
    X3_SCHEDULE_ALERT:'off',BRIDGES_DIGEST:'off'},m=>logs.push(m));
  const slot={day:'2026-12-14',weekday:'Mon'};
  await jobs.run('backup',{...slot,hm:'02:00'},()=>{});
  await jobs.run('selfcheck',{...slot,hm:'04:15'},()=>{});
  await jobs.run('update',{...slot,hm:'03:15'},()=>{throw Error('secret token=abc');});
  fs.writeFileSync(path.join(dir,'brief.json'),JSON.stringify({day:'2099-01-01',state:'secret',note:'secret 123456789012345678'}));
  fs.writeFileSync(path.join(dir,'drift.json'),JSON.stringify({day:'2099-01-01',state:'complete'}));
  const now=new Date('2026-12-15T04:00Z'); // Mon 23:00 Eastern: the morning report was missed
  const names=jobs.attention(now);
  assert.deepEqual(names,['Update check','Morning report','X3 brief','X3 drift']);
  assert.doesNotMatch(names.join('\n'),/\d{4}-\d\d|\d\d:\d\d|failed|unknown|secret|future|record|token|\d{17}/i);
  assert.match(jobs.issues(now).join('\n'),/failed/);
  assert.equal(names.length,jobs.issues(now).length);
  for(const quiet of ['PC checkpoint','Hub self-test','Knowledge check','X3 weekly','Bridges digest'])assert.ok(!names.includes(quiet));
});

test('only a scheduled update scan can report counts only, without hiding errors or replaying',async t=>{
  const dir=temp(t),slot={day:'2026-12-20',weekday:'Sun'},now=Date.parse('2026-12-20T23:00Z');
  const jobs=create(dir,{},()=>{});
  for(const [key,hm] of [['swurgent','12:10'],['swupdates','17:40'],['quiz','04:35']])
    await jobs.run(key,{...slot,hm},()=> 'counts-only');
  const again=create(dir,{});
  assert.equal(again.report(now).filter(s=>s.includes('Ubuntu counts only')).length,2);
  assert.ok(again.attention(now).includes('Knowledge check'));
  assert.ok(!again.attention(now).some(s=>/software updates/i.test(s)));
  let calls=0;
  await again.run('swurgent',{...slot,hm:'12:10'},()=>calls++);
  assert.equal(calls,0);
});
