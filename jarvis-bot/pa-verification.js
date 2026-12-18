'use strict';
// Persist only the approved target and check times. There is no install or reboot path here.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const minute=60000;
const version=v=>typeof v==='string' && /^\d+(?:\.\d+){1,5}$/.test(v);
function target(item){
  const {id,from,to,uid,rev}=item||{};
  if(typeof id!=='string')return null;
  if(['7zip.7zip','VideoLAN.VLC','Notepad++.Notepad++'].includes(id)&&version(from)&&version(to)&&from!==to)
    return {id,from,to};
  if(/^KB\d{6,8}$/.test(id)&&typeof uid==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(uid)&&
     Number.isSafeInteger(rev)&&rev>0&&rev<1e9)return {id,uid,rev};
  return null;
}
function create(dir,now=Date.now){
  let running=false;
  function read(){
    return fs.readdirSync(dir).filter(f=>/^[a-f0-9-]{36}\.json$/.test(f)).map(f=>{
      const file=path.join(dir,f);
      const {item,next,start,tries,receipt}=JSON.parse(fs.readFileSync(file,'utf8'));
      if(!target(item)||![next,start,tries].every(Number.isSafeInteger)||tries<0)throw Error('Invalid PA follow-up');
      return {file,item:target(item),next,start,tries,receipt};
    });
  }
  function save({file,...data}){
    fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
  }
  function begin(item){
    const safe=target(item);
    if(!safe)throw Error('Invalid target');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    if(read().some(r=>r.item.id===safe.id))return null;
    const file=path.join(dir,require('node:crypto').randomUUID()+'.json');
    const start=now();
    save({file,item:safe,start,next:start+2*minute,tries:0});
    return ()=>fs.rmSync(file,{force:true});
  }
  async function tick({busy,worker,post}){
    if(running||!fs.existsSync(dir))return;
    const row=read().sort((a,b)=>a.next-b.next)[0];
    if(!row||row.next>now())return;
    running=true;
    try{
      const {item,file}=row;
      const expired=now()-row.start>=90*minute;
      if(!expired&&busy())return;
      const attempt=!row.receipt&&!expired&&row.tries<3;
      save({...row,next:now()+5*minute,tries:row.tries+Number(attempt)});
      let {result,restart}=row.receipt||{};
      if(attempt){
        try{
          const raw=await worker('verifyupdate',90000,JSON.stringify(item));
          const match=/^@@verified (\{[^\r\n]*\})$/.exec(raw.trim());
          if(match)({result,restart}=JSON.parse(match[1]));
        }catch{}
      }
      if(!fs.existsSync(file))return;
      const verified=result==='installed';
      if(attempt&&!verified&&row.tries<2)return;
      const name=item.id+(item.to?' '+item.to:' revision '+item.rev);
      const state=verified?'installation verified':result==='unchanged'&&item.from?
        'still reporting '+item.from:'installation unverified';
      const flag=restart===true?'Windows requests a restart.':restart===false?'No Windows restart flag.':'Restart status unknown.';
      const message='PA PC · '+name+' · '+state+'. '+flag+
        (verified?'':' Check the installed version or Windows Update history before retrying.')+' No automatic install retry or restart.';
      save({...row,next:now()+5*minute,receipt:{
        result:verified?'installed':result==='unchanged'?'unchanged':'unknown',
        restart:typeof restart==='boolean'?restart:null
      }});
      await post(message);
      fs.rmSync(file,{force:true});
    }finally{running=false;}
  }
  return {begin,tick};
}
module.exports={create,...create(path.join(os.homedir(),'hub','pa-verification'))};
