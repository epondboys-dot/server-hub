'use strict';
// A restart acknowledgement only means Windows accepted a request. Observe the next boot independently.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const minute=60000;
function assessment(sent,now,h){
  const age=now-sent;
  if(age<2*minute)return null;
  const late=age>=20*minute;
  const boot=h?.bootTimeMs;
  // Windows gives one minute's notice. Leave some margin for clock skew.
  const fresh=Number.isSafeInteger(boot)&&boot>sent+30000&&boot<=now;
  if(!fresh){
    if(!late)return null;
    return 'PA PC restart unverified after 20 minutes. '+(!h?'Worker unreachable.':!Number.isSafeInteger(boot)?
      'Worker did not report a boot time.':'No new boot timestamp in the request window.')+
      ' Send `recovery check` before retrying. No automatic restart.';
  }
  const issues=[];
  if(!h.desktopUser)issues.push('desktop sign-in unverified');
  if(h.sshState!=='Running')issues.push('SSH status unverified');
  if(!/^\d+\.\d+/.test(h.claudeVersion))issues.push('Claude version check unavailable');
  if(!/^(?:codex(?:-cli)? )?\d+\.\d+/.test(h.codexVersion))issues.push('Codex version check unavailable');
  if(h.sshStartMode!=='Auto')issues.push('automatic SSH startup unverified');
  if(h.autoLogonEnabled!==true)issues.push('automatic sign-in unverified');
  if(!h.codexRunner||!['Ready','Running'].includes(h.codexRunnerState))issues.push('Codex runner unavailable');
  if(typeof h.rebootPending!=='boolean')issues.push('Windows restart status unknown');
  else if(h.rebootPending)issues.push('Windows still requests a restart');
  if(issues.length&&!late)return null;
  return 'PA PC reboot verified. '+(issues.length?'Still needs attention · '+issues.join(', ')+'. No automatic restart.':
    'Desktop signed in, SSH running, Claude and Codex version checks passed. No Windows restart flag. Check `software updates` for remaining patches. Agent sign-in and file access untested.');
}
function create(file,clock=Date.now){
  let checking=false;
  function read(){
    try{
      const row=JSON.parse(fs.readFileSync(file,'utf8'));
      if(Number.isSafeInteger(row.sent)&&Number.isSafeInteger(row.next))return row;
    }catch{}
    return null;
  }
  function save(row){
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(file+'.tmp',JSON.stringify(row),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
  }
  function start(sent=clock()){save({sent,next:sent+2*minute});}
  async function tick(probe,post){
    if(checking)return;
    const row=read();
    if(!row||clock()<row.next)return;
    checking=true;
    try{
      save({...row,next:clock()+2*minute});
      let h;
      try{h=await probe();}catch{}
      if(read()?.sent!==row.sent)return;
      const text=assessment(row.sent,clock(),h);
      if(!text)return;
      await post(text);
      if(read()?.sent===row.sent)fs.rmSync(file,{force:true});
    }finally{checking=false;}
  }
  return {start,tick};
}
module.exports={create,assessment,...create(path.join(os.homedir(),'hub','pa-recovery.json'))};
