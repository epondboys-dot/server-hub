'use strict';
// Owner HQ only. "Use local repair <model:tag>" previews an installed specialist. Repeat with "confirm" to assign it.
// "Use local repair status" checks the assignment. "Use local repair off" previews disabling it. No downloads or restarts.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const specialist=require('./repair-specialist');
const matches=text=>/^(?:confirm\s+)?use\s+local\s+repair\b/i.test(text.trim());
const valid=name=>typeof name==='string'&&/^[a-z0-9][a-z0-9./_-]*:[a-z0-9][a-z0-9._-]*$/i.test(name)&&specialist.model({OLLAMA_REPAIR_MODEL:name})===name;

async function inspect(cfg,name){
  const host=cfg.OLLAMA_URL||'http://127.0.0.1:11434';
  if(!/^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/.test(host))throw Error();
  await require('./model-bakeoff').localTag(cfg,name);
  const res=await fetch(host+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw Error();
  const found=(await res.json()).models.filter(r=>r.name===name);
  if(found.length!==1||found[0].remote_host||found[0].remote_model)throw Error();
  const digest=found[0].digest?.replace(/^sha256:/,'');
  if(!/^[a-f0-9]{64}$/.test(digest))throw Error();
  return digest;
}
function create({cfg,file=path.join(os.homedir(),'hub','repair-role.json'),verify=inspect,now=Date.now,busy=()=>false,changed=()=>{}}){
  let pending=null,working=false;
  function apply(name,digest){
    cfg.OLLAMA_REPAIR_MODEL=name;
    cfg.repairDigest=digest;
  }
  try{
    const row=JSON.parse(fs.readFileSync(file,'utf8'));
    if(row?.version===1&&valid(row.name)&&/^[a-f0-9]{64}$/.test(row.digest))apply(row.name,row.digest);
    else apply('');
  }catch(e){if(e.code!=='ENOENT')apply('');}
  async function run(text,{author,channel,home,owner,brain,attachments,guild}){
    if(!owner||!author||!home||channel!==home||brain||attachments||!guild)return null;
    const match=/^(confirm\s+)?use\s+local\s+repair(?:\s+(\S+))?$/i.exec(text.trim());
    const target=match?.[2]||'status',current=specialist.model(cfg);
    if(!match||!['off','status'].includes(target)&&!valid(target))return 'Use local repair <installed model:tag>, status or off.';
    if(target==='status'){
      if(!current)return 'Repair specialist is off.';
      try{
        const live=await verify(cfg,current);
        if(cfg.repairDigest&&cfg.repairDigest!==live)return 'Repair specialist paused. Installed revision changed. Preview use local repair '+current+' again.';
        return 'Repair specialist: '+current+' ('+live.slice(0,12)+'). Installed locally. Only shadow edits and comparison suggestions. Independent review stays in place.';
      }catch{return 'Repair specialist configured but unavailable. Check models.';}
    }
    if(working||busy())return 'Busy. Wait for other work to finish before changing the repair specialist.';
    working=true;
    const preview=pending;
    pending=null;
    try{
      if(match[1]&&(!preview||preview.author!==author||preview.target!==target||preview.channel!==channel||preview.until<=now()))
        return 'No matching preview. Send use local repair '+target+' first.';
      const digest=target==='off'?'':await verify(cfg,target);
      if(!match[1]){
        pending={author,channel,target,digest,until:now()+300000};
        return 'Repair specialist: '+(current||'off')+' -> '+target+(digest?' ('+digest.slice(0,12)+')':'')+'. Only edit practice and numbered leads. No writes or review authority. Send confirm use local repair '+target+' within 5 minutes.';
      }
      if(preview.digest!==digest||busy()||preview.until<=now())return 'Model, availability or preview changed. Preview again.';
      const name=target==='off'?'':target;
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      const temp=file+'.'+require('node:crypto').randomUUID();
      fs.writeFileSync(temp,JSON.stringify({version:1,name,digest}),{mode:0o600,flag:'wx'});
      fs.renameSync(temp,file);
      apply(name,digest);
      try{changed();}catch{return 'Assignment saved. Reload to refresh the display.';}
      return 'Repair specialist: '+target+'. Main brain and reviewer unchanged.';
    }catch{return 'Could not verify the installed model or save the repair setting. Check models and preview again.';}
    finally{working=false;}
  }
  return {run};
}
module.exports={create,matches,inspect};
