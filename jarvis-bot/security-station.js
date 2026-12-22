'use strict';
// Dispatch policy for scheduled jobs, machine adapters and cross-channel reports.
// Only fixed labels reach the local audit. Never store arguments, IDs or message text.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const permissions={
  deskRead:['status','report','updates'],
  deskControl:['pause','resume','stop','start','restart'],
  paWorker:['health','updates','inventory','verifyupdate','installupdate','tools','selfupdate'],
  paRead:['health','updates','inventory','verifyupdate'],
  paInstall:['installupdate'],
  nightlyPA:['selfupdate','tools'],
  nightlyHub:['tools','hub tools'],
  ownerHub:['hub','tools','hub tools','desk','repairclaude','repaircodex'],
  schedule:['selfcheck','quiz','backup','swurgent','swupdates','update','morning','brief','staff','drift','week','schedule','founders']
};
function create(dir=path.join(os.homedir(),'hub','security-station')){
  const file=path.join(dir,'blocks.json');
  let fault=false;
  const scope=k=>Object.hasOwn(permissions,k)?k:['x3','staff','founders','library'].includes(k)?k:'unknown';
  function read(){
    try{
      const rows=JSON.parse(fs.readFileSync(file,'utf8'));
      if(!Array.isArray(rows))throw Error();
      return rows.slice(-50).filter(x=>x && typeof x.area==='string' && scope(x.area)===x.area &&
        Number.isSafeInteger(x.at)&&x.at>0&&x.at<8640000000000000).map(({area,at})=>({area,at}));
    }catch(e){if(e.code!=='ENOENT')fault=true;return [];}
  }
  function block(area){
    try{
      const rows=read();
      rows.push({area:scope(area),at:Date.now()});
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      fs.writeFileSync(file+'.tmp',JSON.stringify(rows.slice(-50)),{mode:0o600});
      fs.renameSync(file+'.tmp',file);
    }catch{fault=true;}
    throw Error('Security Station blocked '+scope(area)+'. Check permissions in owner HQ.');
  }
  function allow(area,action){
    if(!Object.hasOwn(permissions,area)||!permissions[area].includes(action))block(area);
    return action;
  }
  async function destination(area,id,{registry,home,staff,fetch}){
    const rule=registry?.get(id);
    const valid=area==='x3'?rule?.profile==='x3-owner' :
      area==='staff'?id===staff && (!rule || rule.profile==='x3-staff') :
      area==='founders' && rule?.profile==='bridges-founders' && rule.commands?.includes('status');
    if(!valid || !registry || id===home || !/^\d{17,20}$/.test(id))block(area);
    let channel;
    try{channel=await fetch(id);}catch{block(area);}
    if(channel?.id!==id || !channel.isTextBased?.() || !require('./x3-staff').privateChannel(channel))block(area);
    if(area==='staff'){
      const owner=[...registry].find(([,r])=>r.profile==='x3-owner')?.[0];
      if(!owner || owner===id)block(area);
      let anchor;
      try{anchor=await fetch(owner);}catch{block(area);}
      if(anchor?.id!==owner || !anchor.guildId || anchor.guildId!==channel.guildId)block(area);
    }
    return channel;
  }
  function report(){
    const rows=read(),last=rows.at(-1);
    return ['Guarded routes: scheduled jobs, PA maintenance, desk, updater, X3 and founder reports.',
      'Recent blocks (last 50): '+rows.length+(last?' · latest '+last.area+' '+new Date(last.at).toISOString():''),
      fault?'Block history may be incomplete.':''].filter(Boolean).join('\n');
  }
  return {allow,destination,report,block};
}
// Names-only summary for the owner: keep fixed schedule labels and drop anything else.
function jobsLine(names){
  const known=new Set(Object.values(require('./brain-jobs').schedule({})).map(([label])=>label));
  const shown=[...new Set(Array.isArray(names)?names:[])].filter(n=>typeof n==='string' && known.has(n));
  return 'Scheduled jobs needing attention: '+(shown.length?shown.length+' · '+shown.join(', '):'none');
}
module.exports={create,jobsLine,...create()};
