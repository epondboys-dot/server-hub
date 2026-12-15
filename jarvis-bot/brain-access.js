'use strict';
const {randomBytes}=require('node:crypto');
const PORT=47831;
const validHost=h=>typeof h==='string'&&/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/i.test(h);
const openRequest=text=>/^(?:(?:hey )?jarvis[, ]+)?(?:(?:please|can you|could you) )?(?:open|show|launch|send|pull up)(?: me)? (?:(?:the|my|your|jarvis|visual|live|web|mobile|local|hosted) )*(?:brain(?: dashboard)?|web dashboard|live dashboard)[?!.]*$/i.test(text.trim());

// The displayed challenge is a public identifier only. Its bearer credential
// stays in the requesting tab, bound to the Serve identity for this session.
function sessions(now=Date.now){
  const entries=new Map();
  function prune(){
    for(const [key,v] of entries)if(v.until<=now())entries.delete(key);
  }
  function issue(login){
    prune();
    if(entries.size>=32)return null;
    const key=randomBytes(32).toString('base64url');
    let code;
    do{code=randomBytes(5).toString('hex').toUpperCase();}while([...entries.values()].some(v=>v.code===code));
    entries.set(key,{login,code,until:now()+120000,active:false});
    return {key,code};
  }
  function approve(code){
    prune();
    const v=[...entries.values()].find(r=>r.code===code&&!r.active);
    if(!v)return false;
    v.active=true;v.until=now()+30*60000;
    return true;
  }
  function get(key,login){
    prune();
    const v=entries.get(key);
    return v&&v.login===login?v:null;
  }
  return {issue,approve,get,revoke:key=>entries.delete(key),clear:()=>entries.clear()};
}

// Dec 15 (owner): every configured owner account is the same person, so any of them can open, pair and close the
// brain in HQ. The view shows the personal goals of whoever opened it last.
function create({channel,owner,owners,domain,read,start=require('./local-console').start,port=PORT}){
  const allowed=new Set([].concat(owners??owner??[]).filter(id=>typeof id==='string'&&id));
  let active,starting,viewer=[...allowed][0];
  const origin=validHost(domain)?'https://'+domain+':8443':null;
  const link=()=> 'Open the [Jarvis brain]('+origin+'/) on a device connected to Tailscale. Pair only the code on your own screen. Use “close brain” to disconnect all tabs.';
  async function command(text,user,room){
    if(!allowed.size||!channel||!allowed.has(user)||room!==channel)return null;
    const match=/^pair brain ([a-f0-9]{10})$/i.exec(text.trim());
    if(/^close brain[.!]?$/i.test(text.trim())){
      if(starting)await starting.catch(()=>{});
      active?.close();active=null;
      return 'Brain sessions closed.';
    }
    if(match)return active?.sessions.approve(match[1].toUpperCase())?'Paired for up to 30 minutes. Return to your browser.':'No matching request. Open the brain again and check the code.';
    if(!openRequest(text))return null;
    viewer=user;
    if(!origin)return 'Private web access needs one-time Mac setup. When idle run `sudo bash /opt/jarvis-bot/setup-brain.sh` on Jarvis. The Discord dashboard is still available.';
    if(!active){
      try{
        starting ||= (async()=>{
          const access=sessions();
          const service=await start({read:()=>read(viewer),remote:{origin,access,port},ttl:60*60000});
          active={sessions:access,close:service.close};
          const instance=active;
          service.onClose(()=>{if(active===instance)active=null;});
        })();
        await starting;
      }catch{return 'Could not start the private brain. Check the Mac setup and port.';}
      finally{starting=null;}
    }
    return link();
  }
  return {command};
}
module.exports={create,sessions,openRequest,validHost,PORT};
