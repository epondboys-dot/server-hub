'use strict';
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
