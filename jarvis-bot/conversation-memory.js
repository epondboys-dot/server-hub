'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {mask}=require('./training');

// A channel's array is also its generation token. A reset detaches all
// outstanding replies so they cannot recreate the previous conversation.
function create(file,log=console.error){
  const channels=new Map();
  let timer,dirty=false;
  function clean(role,content){
    return {role,content:mask(content).slice(0,1500)};
  }
  try{
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(!data || typeof data!=='object' || Array.isArray(data))throw Error();
    for(const [key,rows] of Object.entries(data)){
      if(!Array.isArray(rows))continue;
      const safe=rows.filter(r=>['assistant','user'].includes(r?.role) && typeof r.content==='string')
        .slice(-20).map(r=>clean(r.role,r.content));
      channels.set(key,safe);
    }
  }catch(error){
    if(error.code!=='ENOENT')log('Conversation history unavailable at startup.');
  }
  function flush(){
    clearTimeout(timer);
    timer=undefined;
    if(!dirty)return true;
    const tmp=file+'.'+randomUUID()+'.tmp';
    try{
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      fs.writeFileSync(tmp,JSON.stringify(Object.fromEntries(channels)),{mode:0o600,flag:'wx'});
      fs.renameSync(tmp,file);
      dirty=false;
      return true;
    }catch{
      try{fs.unlinkSync(tmp);}catch{}
      log('Conversation history could not be saved.');
      return false;
    }
  }
  function save(){
    dirty=true;
    if(!timer)timer=setTimeout(()=>{timer=undefined;flush();},1000);
  }
  function open(key){
    if(!channels.has(key))channels.set(key,[]);
    const rows=channels.get(key);
    function remember(role,content){
      if(channels.get(key)!==rows)return;
      const item=clean(role,content);
      rows.push(item);
      if(rows.length>20)rows.splice(0,rows.length-20);
      save();
      return item;
    }
    function remove(item){
      if(channels.get(key)!==rows)return;
      const i=rows.indexOf(item);
      if(i>=0){rows.splice(i,1);save();}
    }
    return {remember,remove,snapshot:()=>channels.get(key)===rows?rows.slice():[]};
  }
  function reset(key){
    channels.delete(key);
    dirty=true;
    return flush();
  }
  return {open,flush,reset};
}
module.exports={create};
