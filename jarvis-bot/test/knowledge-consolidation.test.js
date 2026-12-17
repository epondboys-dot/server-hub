'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'brain-publish-'));
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
process.env.HOME=process.env.USERPROFILE=home;
process.env.KB_DIR=path.join(home,'kb');
process.env.KB_PROJECTS=path.join(home,'projects');
const kb=require('../knowledge');
function answer(id,plan,channel='hq'){
  return {id,channel,kind:'look',status:'answered',repo:'server-hub',profile:'owner',request:'Which command?',plan,
    acceptedLook:require('node:crypto').createHash('sha256').update(plan).digest('hex')};
}
test('current owner answers replace old copies only in scope and withdrawal cannot revive an older answer',()=>{
  const tasks=[answer('T10','latest'),answer('T9','previous'),answer('T2','elsewhere','other'),
    {...answer('T11','unrated'),acceptedLook:undefined},{id:'T5',status:'done',plan:'ignore',dismissed:true},
    {id:'T6',status:'failed',plan:'unverified fix',error:'raw output'},
    {id:'T7',status:'done',summary:'X3 schedule'}, {id:'T8',status:'done',summary:'password=example123'}];
  delete tasks[3].acceptedLook;
  const text=()=>kb.taskMaterial({tasks}).map(r=>r.text).join(' ');
  assert.match(text(),/latest/);
  assert.doesNotMatch(text(),/previous|ignore|unrated|unverified fix|schedule|password/);
  tasks[0].plan='edited';
  assert.doesNotMatch(text(),/previous|edited/);
  tasks[0].acceptedLook=null;
  assert.doesNotMatch(text(),/previous|edited/);
  assert.match(text(),/elsewhere/);
  assert.equal(tasks[1].plan,'previous');
});
test('cards, search and playbook publish together, survive failure and retire without deleting archives',async t=>{
  const repo=path.join(home,'projects/server-hub'),dir=path.join(home,'hub/tasks');
  fs.mkdirSync(path.join(repo,'.git'),{recursive:true});
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(repo,'README.md'),'Current project');
  const put=tasks=>fs.writeFileSync(path.join(dir,'tasks.json'),JSON.stringify({tasks}));
  let marker='first',fail=false,calls=0;
  t.mock.method(global,'fetch',async(url,opts)=>{
    if(url.endsWith('/api/show'))return Response.json({details:{family:'test'}});
    if(url.endsWith('/api/chat')){calls++;return Response.json({message:{content:marker}});}
    return Response.json({embeddings:fail?[]:JSON.parse(opts.body).input.map(()=>[0,1])});
  });
  const learn=(cards=true)=>kb.learn({cards,log(){}});
  put({T1:answer('T1','before')});
  await learn();
  assert.equal(calls,2);
  marker='second';fail=true;
  put({T2:answer('T2','after')});
  await assert.rejects(learn(),/incomplete search/);
  assert.match(kb.skillCard('server-hub'),/first/);
  assert.match(kb.playbook(),/first/);
  assert.equal(calls,4);
  fail=false;
  await learn();
  assert.equal(calls,6);
  assert.match(kb.skillCard('server-hub'),/second/);
  assert.match(kb.playbook(),/second/);
  await learn();
  assert.equal(calls,6);
  put({});
  await learn(false);
  assert.equal(kb.playbook(),null);
  assert.equal(kb.skillCard('server-hub'),null);
  assert.deepEqual(kb.stats().skillCards,[]);
  assert.ok(fs.existsSync(path.join(home,'kb/skills/agents-playbook.md')));
  assert.ok((await kb.search('test',20)).every(r=>!r.source.startsWith('skill card')));
  const db=new (require('node:sqlite').DatabaseSync)(path.join(home,'kb/kb.sqlite'));
  db.exec("UPDATE meta SET value='broken' WHERE key='learnProgress'");
  db.close();
  assert.match(kb.learnStatus(),/progress unavailable.*Last published/);
});
test('startup index contention has finite idle retries and cancels immediately during update',async()=>{
  const db=new (require('node:sqlite').DatabaseSync)(path.join(home,'kb/learn-lock.sqlite'));
  try{
    db.exec('BEGIN IMMEDIATE');
    const delays=[];
    assert.deepEqual(await kb.reindex({startup:true,wait:async ms=>delays.push(ms)}),{busy:true});
    assert.deepEqual(delays,[120000,60000,300000,900000]);
    assert.match(kb.recoveryStatus(),/deferred/);
    await assert.rejects(kb.reindex({startup:true,wait:async()=>kb.stopReindex()}),/abort/i);
    assert.equal(kb.recoveryStatus(),'');
    let n=0;
    const result=await kb.reindex({startup:true,idle:()=>n>1,wait:async()=>{
      if(++n===1)db.exec('ROLLBACK');
      assert.deepEqual(await kb.reindex(),{busy:true});
    }});
    assert.equal(n,2);
    assert.deepEqual(result,{unchanged:true});
  }finally{db.close();}
});
