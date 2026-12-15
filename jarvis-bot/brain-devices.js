'use strict';
// Dec 15 (owner): a paired phone or computer can stay remembered for a few days so the private brain opens like an app.
// Only a SHA-256 of each device key is stored, with the Tailscale login it was issued to. "Close brain" forgets all.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const MAX_DEVICES=8;

function create({file=path.join(os.homedir(),'hub/brain/devices.json'),days=7,now=Date.now}={}){
  const span=Math.min(30,Math.max(1,Number(days)||7))*86400000;
  const digest=key=>createHash('sha256').update(key).digest('hex');
  function load(){
    try{
      const list=JSON.parse(fs.readFileSync(file,'utf8'));
      return Array.isArray(list)?list.filter(d=>d&&/^[a-f0-9]{64}$/.test(d.hash)&&typeof d.login==='string'&&
        Number.isFinite(d.until)&&d.until>now()):[];
    }catch{return [];}
  }
  function save(list){
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    const tmp=file+'.'+randomBytes(6).toString('hex');
    fs.writeFileSync(tmp,JSON.stringify(list),{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,file);
  }
  return {
    issue(login,label){
      const key=randomBytes(32).toString('base64url'),until=now()+span;
      save([...load(),{hash:digest(key),login,label:String(label||'Device').slice(0,24),created:now(),until}].slice(-MAX_DEVICES));
      return {key,until};
    },
    check(key,login){
      if(typeof key!=='string'||!/^[\w-]{43}$/.test(key)||!login)return null;
      const wanted=Buffer.from(digest(key));
      return load().find(d=>d.login===login&&timingSafeEqual(Buffer.from(d.hash),wanted))||null;
    },
    revoke(key){
      if(typeof key!=='string')return;
      const hash=digest(key);
      const list=load();
      if(list.some(d=>d.hash===hash))save(list.filter(d=>d.hash!==hash));
    },
    clear(){if(fs.existsSync(file))save([]);},
    until(){return load().reduce((latest,d)=>Math.max(latest,d.until),0);},
    count(){return load().length;},
    days:span/86400000
  };
}
module.exports={create,MAX_DEVICES};
