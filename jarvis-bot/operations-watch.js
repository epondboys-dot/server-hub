'use strict';
const names=['BOT','OLLAMA','BACKUP','PA','DESK','MORNING'];
const valid=id=>typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
function configured(cfg){
  const ids=names.map(n=>cfg['HC_'+n]).filter(Boolean);
  return ids.every(valid)&&new Set(ids).size===ids.length?ids.length:-1;
}
async function ping(cfg,name,send=fetch){
  const id=cfg['HC_'+name];
  if(!names.includes(name)||!valid(id)||configured(cfg)<1)return false;
  try {
    const r=await send('https://hc-ping.com/'+id,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000)});
    return r.ok;
  }catch{return false;}
}
async function readings(cfg,health,send=fetch){
  const ok=key=>health.machines.some(m=>m.online===true&&m.readings.some(r=>r.key===key&&r.level==='ok'));
  const signals={BOT:true,OLLAMA:['jarvis.ollama','jarvis.role.fast','jarvis.role.agent'].every(ok),
    BACKUP:ok('jarvis.backup'),PA:ok('pa.codex'),DESK:ok('ts.desk')&&ok('ts.paper')};
  return Promise.all(Object.keys(signals).filter(k=>signals[k]).map(k=>ping(cfg,k,send)));
}
module.exports={configured,ping,readings};
