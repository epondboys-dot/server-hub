'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {create}=require('../conversation-memory');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-memory-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'history.json');
}
test('reset survives restart and invalidates outstanding replies without affecting other channels',t=>{
  const file=fixture(t),history=create(file);
  const a=history.open('a'),b=history.open('b');
  a.remember('user','earlier');
  b.remember('user','keep');
  history.flush();
  assert.equal(history.reset('a'),true);
  assert.deepEqual(create(file).open('a').snapshot(),[]);
  history.open('a').remember('user','new');
  a.remember('assistant','late');
  history.flush();
  assert.deepEqual(a.snapshot(),[]);
  const restarted=create(file);
  assert.deepEqual(restarted.open('a').snapshot(),[{role:'user',content:'new'}]);
  assert.equal(restarted.open('b').snapshot()[0].content,'keep');
});
test('history limits and masks old and new messages, and removes only the appropriate concurrent question',t=>{
  const file=fixture(t);
  fs.writeFileSync(file,JSON.stringify({a:[{role:'system',content:'drop'},{role:'user',content:'token=abcdefghij'}],b:null}));
  const h=create(file),a=h.open('a');
  assert.deepEqual(a.snapshot(),[{role:'user',content:'token=[masked]'}]);
  const first=a.remember('user','one');
  a.remember('user','two');
  a.remove(first);
  assert.equal(a.snapshot().at(-1).content,'two');
  for(let i=0;i<22;i++)a.remember('assistant','password=abcdefghij '+'.'.repeat(3000));
  assert.equal(a.snapshot().length,20);
  assert.equal(a.snapshot()[0].content.length,1500);
  h.flush();
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/abcdefghij|drop/);
});
test('failed save is reported and can be retried without logging content',t=>{
  const file=fixture(t),log=[],h=create(file,m=>log.push(m));
  fs.mkdirSync(file);
  h.open('a').remember('user','private');
  assert.equal(h.reset('a'),false);
  assert.doesNotMatch(log.join(' '),/private/);
  fs.rmdirSync(file);
  assert.equal(h.flush(),true);
});
