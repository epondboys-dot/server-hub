'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const directory=()=>path.join(os.homedir(),'hub','bakeoff');
const newest='https://ollama.com/library?sort=newest';
const proposed='https://api.github.com/repos/ollama/ollama/pulls?state=open&per_page=100';
const family=/^[a-z0-9][a-z0-9.-]{0,44}$/;
const tag=/^[a-z0-9][a-z0-9.-]{0,44}:[a-z0-9][\w.-]{0,70}$/i;
const valid=s=>typeof s==='string' && tag.test(s) && !/cloud/i.test(s);
function read(dir,file) {
  try {const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));return data.version===1?data:{};} catch{return {};}
}
function save(dir,file,data) {
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const dest=path.join(dir,file);
  fs.writeFileSync(dest+'.tmp',JSON.stringify({...data,version:1}),{mode:0o600});
  fs.renameSync(dest+'.tmp',dest);
}
async function get(url) {
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6000)});
  if(!r.ok) throw Error('Source unavailable');
  let data='';
  for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
    data+=chunk;
    if(data.length>6000000) throw Error('Source too large');
  }
  return data;
}
function families(html) {
  return [...new Set([...html.matchAll(/href="\/library\/([a-z0-9.-]+)"/g)].map(m=>m[1]).filter(s=>family.test(s)))].slice(0,30);
}
function tags(html,name) {
  const rows=new Map();
  for(const [,model,raw] of html.matchAll(/href="\/library\/([^"]+)"([^]*?)<\/a>/g)) {
    if(!valid(model)||!model.startsWith(name+':')||rows.has(model)) continue;
    const label=raw.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    const hash=label.match(/\b[a-f0-9]{12}\b/)?.[0];
    const sizes=[...label.matchAll(/(\d+(?:\.\d+)?)\s*(GB|MB)\b/gi)].map(m=>Number(m[1])*(m[2].toUpperCase()==='MB'?0.001:1));
    if(!hash || !sizes.length || /\bcloud\b/i.test(label)) continue;
    const gb=Math.max(...sizes);
    const roles=/embed/i.test(name)?['embeddings']:[...(/coder|devstral/.test(name)?['repair']: [gb<=10?'fast':'agent']),...(/image input/i.test(label)?['vision']:[])];
    rows.set(model,{model,hash,gb,roles});
  }
  return [...rows.values()].slice(0,100);
}
function proposals(rows) {
  return rows.flatMap(p=>{
    const m=/^(?:model[s]?[:/ ]+[\w.-]*:?\s*|[\w.-]+:\s*)?(?:add support for|support|add model)\s+([a-z0-9.-]+(?: [a-z0-9.-]+){0,3})$/i.exec(p.title);
    if(!Number.isSafeInteger(p.number)||!m||!/(?:\d|qwen|gemma|llama|mistral|deepseek)/i.test(m[1])||m[1].length>48)return [];
    return [{number:p.number,label:m[1]}];
  }).slice(0,6);
}
let pending;
async function refresh(cfg,{dir=directory(),now=Date.now(),fetchText=get}={}) {
  if(cfg.MODEL_WATCH==='off') return null;
  const last=read(dir,'watch.json');
  const configured=[...new Set((cfg.MODEL_WATCH_FAMILIES||'qwen4,muse-glimmer-1.5,inkling-2-mini,flint-1.1,gemma4,qwen3-embedding,deepseek-v4.1-flash,deepseek-coder-v2,devstral-small-2')
    .split(',').map(s=>s.trim()).filter(s=>family.test(s)))].slice(0,9);
  if(last.checked && now>=last.checked && now-last.checked<86400000 &&
    JSON.stringify(last.configured)===JSON.stringify(configured)) return last;
  if(pending) return pending;
  pending=(async()=>{
    const errors=[];
    async function source(url,parse,fallback,label) {
      try {const rows=parse(await fetchText(url));if(!rows.length && url!==proposed) throw Error();return rows;}
      catch{errors.push(label);return fallback||[];}
    }
    const [listed,ideas]=await Promise.all([
      source(newest,families,last.listed,'library'),
      source(proposed,s=>proposals(JSON.parse(s)),last.ideas,'proposals')
    ]);
    const watched=[...new Set([...configured,...listed.slice(0,3)])];
    const catalog=(await Promise.all(watched.map(name=>source('https://ollama.com/library/'+name+'/tags',s=>tags(s,name).map(r=>({...r,observedAt:now})),
      last.catalog?.filter(r=>r.model.startsWith(name+':')),name)))).flat();
    const seen=new Set(last.seen||[]);
    const changes=[];
    for(const row of catalog) {
      const id=row.model+'@'+row.hash;
      if(last.checked && !seen.has(id))changes.push(row.model);
      seen.add(id);
    }
    const data={version:1,checked:now,configured,listed,ideas,catalog,changes,errors,seen:[...seen].slice(-2500)};
    save(dir,'watch.json',data);
    return data;
  })();
  try{return await pending;}finally{pending=null;}
}
function report(data,brief=false) {
  if(!data)return 'Public model watch is off.';
  const minimum=new Map();
  for(const row of data.catalog){
    const name=row.model.split(':')[0];
    minimum.set(name,Math.min(minimum.get(name)??Infinity,row.gb));
  }
  const oversized=[...minimum].filter(([,gb])=>gb>38);
  const fit=data.catalog.filter(r=>r.gb<=38);
  const changes=data.changes.filter(tag=>fit.some(r=>r.model===tag));
  const list=fit.slice().sort((a,b)=>a.gb-b.gb||Number(a.model.endsWith(':latest'))-Number(b.model.endsWith(':latest')));
  const picks=[...new Set(list.map(r=>r.model.split(':')[0]))].map(name=>list.find(r=>r.model.startsWith(name+':')));
  return ['Model watch · '+new Date(data.checked).toISOString().slice(0,10)+' · '+changes.length+' newly observed local tags or revisions up to 38 GB',
    data.errors.length && 'Incomplete scan, cached results possible · '+data.errors.join(', '),
    changes.length && changes.slice(0,6).join(', '),
    !brief && oversized.length && 'Over 38 GB (smallest observed download): '+oversized.map(([name,gb])=>name+' '+gb+' GB').join(', '),
    'Recent library listings · '+data.listed.slice(0,5).join(', '),
    ...(!brief?picks.map(r=>r.model+' · '+r.gb+' GB · possible '+r.roles.join('/')+' · '+r.hash+
      (r.observedAt===data.checked?'':' · cached')):[]),
    data.ideas.length && 'Open support proposals (unconfirmed, no ETA) · '+data.ideas.slice(0,brief?2:5).map(p=>p.label+' #'+p.number).join(', '),
    !brief && 'Sources · <'+newest+'> and <https://github.com/ollama/ollama/pulls>. Sample of tags up to 38 GB on disk. Runtime fit and quality unverified. No automatic downloads or switches.'
  ].filter(Boolean).join('\n');
}
module.exports={refresh,report,valid,read,save,directory,families,tags,proposals};
