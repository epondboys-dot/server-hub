'use strict';
// Optional owner disaster recovery. Encrypt with an offline owner's age recipient before contacting personal Drive.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const {DatabaseSync,backup}=require('node:sqlite');
function regular(file,dir=false){
  const stat=fs.lstatSync(file);
  if(dir?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)throw Error('Unexpected backup input');
}
async function stage(hub,out){
  regular(hub,true);
  async function copy(rel,sqlite=false){
    let src=hub;
    for(const part of rel.split('/')){
      src=path.join(src,part);
      regular(src,src!==path.join(hub,rel));
    }
    const dest=path.join(out,rel);
    fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
    if(sqlite){
      const db=new DatabaseSync(src,{readOnly:true});
      try{await backup(db,dest);}finally{db.close();}
    }else fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
    fs.chmodSync(dest,0o600);
    if(rel.endsWith('/tasks.json')){
      const s=JSON.parse(fs.readFileSync(dest,'utf8'));
      if(!s.tasks||!Number.isSafeInteger(s.next))throw Error('Invalid records');
    }
  }
  await copy('tasks/tasks.json');
  await copy('training/examples.jsonl');
  await copy('knowledge/kb.sqlite',true);
  if(fs.existsSync(path.join(hub,'phrases.json')))await copy('phrases.json');
  for(const folder of ['lessons','tasks/archive']){
    const dir=path.join(hub,folder);
    if(!fs.existsSync(dir))continue;
    regular(dir,true);
    for(const name of fs.readdirSync(dir)){
      if(folder==='lessons'){
        if(/^[\w.-]+\.md$/.test(name))await copy(folder+'/'+name);
      }else if(/^\d{4}-\d\d-\d\d(?:-\d+)?$/.test(name)){
        const base=folder+'/'+name;
        regular(path.join(hub,base),true);
        if(!fs.existsSync(path.join(hub,base,'archive.json')))continue;
        await copy(base+'/archive.json');
        if(JSON.parse(fs.readFileSync(path.join(out,base,'archive.json'),'utf8')).keep===true)
          await copy(base+'/tasks.json');
        else fs.rmSync(path.join(out,base,'archive.json'));
      }
    }
  }
}
async function run(cfg,{home=os.homedir(),writer=()=>require('./gmail').driveWriter(cfg),execute=exec}={}){
  if(cfg.OFFSITE_BACKUP!=='on')return 'skipped';
  const key=cfg.OFFSITE_RECIPIENT;
  if(!/^age1[a-z0-9]{58}$/.test(key||'')||!cfg.BRAIN_DRIVE_FOLDER_ID)throw Error('Configure backup first');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-recovery-'));
  try{
    const out=path.join(root,'hub'),enc=path.join(root,'snapshot.age');
    await stage(path.join(home,'hub'),out);
    const opts={cwd:root,env:{HOME:root,PATH:'/usr/bin:/bin',COPYFILE_DISABLE:'1'},timeout:120000};
    await execute('/usr/bin/tar',['-czf','snapshot.tgz','hub'],opts);
    await execute('/opt/homebrew/bin/age',['-r',key,'-o',enc,'snapshot.tgz'],opts);
    regular(enc);
    const size=fs.statSync(enc).size;
    if(size<100||size>5*1024*1024)throw Error('Backup outside upload size limit');
    const data=fs.readFileSync(enc);
    if(!data.subarray(0,22).toString().startsWith('age-encryption.org/v1\n'))throw Error('Unexpected encrypted file');
    const drive=await writer();
    await drive.upload({project:'hub',name:'recovery-'+new Date().toISOString().slice(0,10)+'.tgz.age',data,verify:true});
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
module.exports={stage,run};
