'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {audit}=require('../memory-audit');
test('read-only review counts old media separately without exposing names, reading secrets or following links',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'audit-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const hub=path.join(home,'hub');
  for(const dir of ['inbox','secrets','training']) fs.mkdirSync(path.join(hub,dir),{recursive:true});
  const old=path.join(hub,'inbox','sensitive-name');
  fs.writeFileSync(old,'abc');
  fs.utimesSync(old,1,1);
  fs.writeFileSync(path.join(hub,'inbox','recent'),'d');
  fs.writeFileSync(path.join(hub,'training','examples.jsonl'),'feedback');
  fs.writeFileSync(path.join(hub,'secrets','token'),'secret');
  fs.symlinkSync(path.join(hub,'secrets'),path.join(hub,'outbox'),'junction');
  const result=await audit(home);
  assert.match(result,/Incoming attachments: 4 B .*1 file unchanged.*3 B/);
  assert.match(result,/Knowledge and feedback: 8 B/);
  assert.match(result,/Generated files: 0 B/);
  assert.match(result,/Partial scan/);
  assert.doesNotMatch(result,/sensitive-name|token|secret/);
  assert.equal(fs.readFileSync(old,'utf8'),'abc');
  assert.match(await audit(home,Date.now(),1),/Partial scan/);
});

test('superseded tasks retire from direct retrieval without losing the original plan',()=>{
  const {taskMaterial}=require('../knowledge');
  const old={id:'T1',status:'superseded',plan:'old plan'};
  const docs=taskMaterial({tasks:{T1:old,T2:{id:'T2',status:'done',plan:'new plan'}}});
  assert.equal(docs.length,1);
  assert.match(docs[0].text,/new plan/);
  assert.equal(old.plan,'old plan');
});
