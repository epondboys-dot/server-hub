'use strict';

// Only owner-configured public origins. No redirects, cookies, paths, response
// content, tracking strings or arbitrary addresses from chat.
async function site(host,send=fetch) {
  if(!host)return '';
  if(!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,24}$/i.test(host)||/\.(?:local|internal|localhost|lan)$/i.test(host))
    return 'Site configuration invalid';
  try{
    const r=await send('https://'+host+'/',{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(6000)});
    return 'Site · HTTP '+Number(r.status)+(r.ok?' reachable':r.status>=300&&r.status<400?' redirect, destination unchecked':' check needed');
  }catch{return 'Site · unreachable from Jarvis';}
}

async function bridges(cfg,send=fetch,now=Date.now()){
  const parts=[];
  if(cfg.BRIDGES_SITE_HOST)parts.push(await site(cfg.BRIDGES_SITE_HOST,send));
  const id=cfg.BRIDGES_CLICKUP_LIST;
  if(id&&cfg.BRIDGES_CLICKUP_TOKEN){
    try{
      if(!/^\d{1,24}$/.test(id))throw Error();
      const r=await send('https://api.clickup.com/api/v2/list/'+id+'/task?include_closed=false&page=0',{
        headers:{Authorization:cfg.BRIDGES_CLICKUP_TOKEN},redirect:'error',signal:AbortSignal.timeout(7000)});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(!Array.isArray(data.tasks)||data.tasks.some(t=>String(t.list?.id)!==id))throw Error();
      const late=data.tasks.filter(t=>Number(t.due_date)>0&&Number(t.due_date)<now).length;
      parts.push('Bridges ClickUp · '+data.tasks.length+' open · '+late+' past due'+(data.last_page===true?'':' · first page'));
    }catch{parts.push('Bridges ClickUp unavailable');}
  }
  return parts.join('\n');
}
module.exports={site,bridges};
