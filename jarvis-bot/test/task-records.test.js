'use strict';
require('./isolate-home');
// Dec 17: task records were replaced by two test fixtures and then overwritten again by the bot's two-task memory.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=path.join(os.homedir(),'hub','tasks'),file=path.join(dir,'tasks.json');
const make=n=>({next:n+1,tasks:Object.fromEntries([...Array(n)].map((_,i)=>['T'+(i+1),{id:'T'+(i+1),n:i+1,status:'done',repo:'server-hub',request:'r'+i}]))});
fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file,JSON.stringify(make(12)));
const tasks=require('../tasks');
test('truncated records are spotted at start; normal ones are not',()=>{
  const {recordsCheck}=tasks._test;
  assert.equal(recordsCheck(make(12)),null);
  assert.equal(recordsCheck({next:86,tasks:{T68:{},T69:{}}}).startsWith('Task records look truncated: 2 tasks on disk, but task numbers go up to T85'),true);
  assert.equal(recordsCheck({next:10,tasks:{}}),null,'young installs are fine');
  assert.equal(tasks.integrityNote(),null);
});
test('a daily copy is kept before overwriting, and a save that would lose most tasks is refused',()=>{
  const {save,state}=tasks._test;
  assert.equal(Object.keys(state().tasks).length,12);
  save();
  const copies=fs.readdirSync(path.join(dir,'backups'));
  assert.equal(copies.length,1);assert.match(copies[0],/^tasks-\d{4}-\d\d-\d\d\.json$/);
  // Someone restores a bigger file while Jarvis runs with fewer tasks in memory: Jarvis must not overwrite it.
  fs.writeFileSync(file,JSON.stringify(make(30)));
  save();
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(file,'utf8')).tasks).length,30);
  assert.ok(fs.readdirSync(dir).some(f=>f.startsWith('tasks.json.refused-')));
  assert.match(tasks.integrityNote(),/file on disk has 30 tasks but Jarvis has 12 in memory.*`reload`/);
  assert.equal(tasks.integrityNote(),null,'said once');
  // Growth is normal.
  fs.writeFileSync(file,JSON.stringify(make(11)));
  save();
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(file,'utf8')).tasks).length,12);
});
test('only 14 daily copies are kept',()=>{
  const b=path.join(dir,'backups');
  for(let d=1;d<=20;d++)fs.writeFileSync(path.join(b,'tasks-2026-11-'+String(d).padStart(2,'0')+'.json'),'{}');
  fs.rmSync(path.join(b,'tasks-'+new Date().toISOString().slice(0,10)+'.json'),{force:true});
  tasks._test.save();
  const left=fs.readdirSync(b).sort();
  assert.equal(left.length,14);assert.equal(left.at(-1),'tasks-'+new Date().toISOString().slice(0,10)+'.json');
});
