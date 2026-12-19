'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {run}=require('../offsite');
const cfg={OFFSITE_BACKUP:'on',OFFSITE_RECIPIENT:'age1'+'a'.repeat(58),BRAIN_DRIVE_FOLDER_ID:'test'};
test('backup stays disabled until configured and does not contact Drive when encryption fails',async()=>{
  const writer=()=>assert.fail('unexpected Drive call');
  assert.equal(await run({},{writer}),'skipped');
  await assert.rejects(run({OFFSITE_BACKUP:'on'},{writer}),/Configure/);
  assert.equal(require('../brain-jobs').schedule({}).offsite[1],false);
});
test('backup snapshots SQLite, includes retained history only, rejects hardlinks and cleans up after failure',async()=>{
  const home=os.homedir(),hub=path.join(home,'hub');
  for(const dir of ['tasks','knowledge','training','secrets','lessons'])fs.mkdirSync(path.join(hub,dir),{recursive:true});
  const write=(rel,data)=>fs.writeFileSync(path.join(hub,rel),data);
  const state=JSON.stringify({tasks:{},next:88});
  write('tasks/tasks.json',state);write('training/examples.jsonl','{}\n');write('secrets/token','private');write('lessons/one.md','lesson');
  for(const keep of [false,true]){
    const dir='tasks/archive/2026-12-1'+Number(keep);
    fs.mkdirSync(path.join(hub,dir),{recursive:true});write(dir+'/archive.json',JSON.stringify({keep}));write(dir+'/tasks.json',state);
  }
  const db=new DatabaseSync(path.join(hub,'knowledge/kb.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE fixtures(id); INSERT INTO fixtures VALUES(1)');
  let tmp,uploads=0;
  const writer=async()=>({upload:async o=>{
    uploads++;assert.equal(o.project,'hub');assert.equal(o.verify,true);assert.match(o.name,/\.tgz\.age$/);
    assert.ok(!o.data.includes('private'));
  }});
  const execute=async(cmd,args,{cwd})=>{
    tmp=cwd;
    if(cmd.endsWith('/tar')){
      const files=fs.readdirSync(path.join(cwd,'hub'),{recursive:true}).join(' ').replaceAll('\\','/');
      assert.doesNotMatch(files,/secrets|2026-12-10\/tasks/);assert.match(files,/2026-12-11\/tasks.json/);
      const snap=new DatabaseSync(path.join(cwd,'hub/knowledge/kb.sqlite'),{readOnly:true});
      assert.equal(snap.prepare('SELECT id FROM fixtures').get().id,1);snap.close();
    }else fs.writeFileSync(args[3],'age-encryption.org/v1\n'+'x'.repeat(110));
  };
  try{
    await run(cfg,{writer,execute});assert.equal(uploads,1);assert.ok(!fs.existsSync(tmp));
    await assert.rejects(run(cfg,{writer,execute:async(cmd,args,{cwd})=>{tmp=cwd;throw Error('failed');}}),/failed/);
    assert.ok(!fs.existsSync(tmp));
    fs.linkSync(path.join(hub,'secrets/token'),path.join(hub,'lessons/two.md'));
    await assert.rejects(run(cfg,{writer,execute}),/Unexpected backup input/);
    assert.equal(uploads,1);
  }finally{db.close();}
});
