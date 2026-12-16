'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {NAME_OF}=require('./project-catalog');
// Dec 16 (owner): artifacts of every kind a project publishes: presentations, documents and data as well as media.
// HTML and SVG are left out on purpose: they can carry scripts that would run with the brain's own access.
const types={mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',m4a:'audio/mp4',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',
  pdf:'application/pdf',txt:'text/plain',md:'text/plain',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',key:'application/vnd.apple.keynote',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',json:'application/json'};
const DECK=/\b(?:deck|slides?|presentation|pitch|keynote)\b/i;
// Videos, Images, Audio, Presentations, Documents or Data.
function category(name,type){
  if(type.startsWith('video/'))return 'Videos';
  if(type.startsWith('image/'))return 'Images';
  if(type.startsWith('audio/'))return 'Audio';
  if(/presentation|keynote/.test(type)||type==='application/pdf'&&DECK.test(name.replace(/[_-]/g,' ')))return 'Presentations';
  if(/csv|json|spreadsheet/.test(type))return 'Data';
  return 'Documents';
}
const maxSize=type=>(type.startsWith('video/')?128:/presentation|keynote|wordprocessing|spreadsheet|pdf|audio/.test(type)?32:8)*1048576;
const outputType=name=>({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',
  pdf:'application/pdf',md:'text/plain',txt:'text/plain',csv:'text/csv',json:'application/json'})[path.extname(name).slice(1).toLowerCase()];
const keys=new Set(Object.values(NAME_OF));
// Only explicitly published files. No recursive search, inbox, Drive or repository access.
function library(key,home=os.homedir(),wanted){
  if(!keys.has(key))return [];
  const items=[];
  try{
    let dir=fs.realpathSync(home);
    for(const part of ['hub','brain-library',key]){
      dir=path.join(dir,part);
      if(!fs.lstatSync(dir).isDirectory())return [];
    }
    for(const name of fs.readdirSync(dir).sort().slice(0,100)){
      if(!/^[a-z0-9][a-z0-9 _()-]{0,79}\.[a-z0-9]+$/i.test(name)||/secret|password|credential|token|private/i.test(name))continue;
      const type=types[path.extname(name).slice(1).toLowerCase()];
      if(typeof type!=='string')continue;
      const file=path.join(dir,name),st=fs.lstatSync(file);
      if(!st.isFile()||st.nlink!==1||!st.size||st.size>maxSize(type))continue;
      const id=createHash('sha256').update(JSON.stringify([key,name,st.dev,st.ino,st.size,st.ctimeMs])).digest('hex');
      if(!wanted)items.push({id,name,type,size:st.size,group:category(name,type),at:Math.round(st.mtimeMs)});
      else if(wanted===id){
        const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
        try{
          const now=fs.fstatSync(fd);
          if(now.isFile()&&now.nlink===1&&now.ino===st.ino&&now.dev===st.dev&&now.ctimeMs===st.ctimeMs&&now.size===st.size&&fs.realpathSync(file)===file)
            return {fd,type,size:st.size};
        }catch{}
        fs.closeSync(fd);
      }
    }
  }catch{}
  return items;
}
// Files a finished build left in its outbox (the same files `files T<n>` sends in Discord), newest tasks first.
function outputs(key,rows,channel,home,now=Date.now()){
  const outbox=require('./outbox');
  const out=[];
  for(const t of rows.filter(t=>t.channel===channel&&(!t.profile||t.profile==='owner')&&NAME_OF[t.repo]===key&&t.status==='done'&&
      /^T\d{1,12}$/.test(t.id)&&Date.parse(t.finished||t.created||'')>now-30*864e5).sort((a,b)=>b.n-a.n).slice(0,12)){
    for(const f of outbox.list(t.id,home)){
      const type=outputType(f.name);
      if(!type)continue;
      out.push({id:createHash('sha256').update(JSON.stringify([key,t.id,f.name,f.size])).digest('hex'),task:t.id,name:f.name,type,size:f.size,
        group:category(f.name,type),at:Date.parse(t.finished||t.created)});
    }
    if(out.length>=40)break;
  }
  return out;
}
function enrich(data,rows,channel,profiles=[],live,appId,home,building,slug){
  for(const p of data.projects.slice(1)){
    p.library=library(p.key,home);
    p.helpers=profiles.filter(x=>NAME_OF[x.repo]===p.key&&/^[a-z][a-z0-9-]{0,31}$/.test(x.name)).map(x=>x.name);
    const tasks=rows.filter(t=>t.channel===channel&&t.profile==='owner'&&NAME_OF[t.repo]===p.key&&
      ['look','plan'].includes(t.kind)&&/^T\d{1,12}$/.test(t.id)&&!t.dismissed&&!t.cancelRequested);
    p.work=tasks.filter(t=>t.queued||['working','planning','building'].includes(t.status)||t.id===live?.id).slice(-8).map(t=>{
      const worker=t.id===live?.id&&['Claude Code','Codex','Project checks','Local planner','Local research','PA worker'].includes(live.label)?live.label:null;
      return [t.id,worker|| (t.queued?'Queued':'Activity unconfirmed'),t.kind==='look'?'Research':t.status==='planning'?'Planning':'Build / review'];
    });
    if(building?.channel===channel&&building&&NAME_OF[building.repo]===p.key)p.work.push(['Helper','Local planner','Building agent']);
    p.faults=tasks.filter(t=>!t.merged&&p.checks.some(([id,outcome])=>id===t.id&&outcome==='failed'))
      .map(t=>[t.id,t.status==='failed'||t.checkResults?.some(c=>c.status==='failed')?'Failed':'Unverified']);
    if(p.key==='bridges-test'&&/^[a-f0-9]{24}$/i.test(appId||''))p.preview='https://app.base44.com/apps/'+appId+'/editor/preview';
    p.outputs=outputs(p.key,rows,channel,home);
    // Merged pull requests from the last 30 days, linked to GitHub.
    p.links=rows.filter(t=>t.channel===channel&&(!t.profile||t.profile==='owner')&&NAME_OF[t.repo]===p.key&&Number.isInteger(t.pr)&&t.merged&&
      Date.parse(t.merged)>Date.now()-30*864e5).sort((a,b)=>Date.parse(b.merged)-Date.parse(a.merged)).slice(0,8).map(t=>{
      const s=slug?.(t.repo);
      return {task:t.id,label:'PR #'+t.pr+' · '+String(t.request||'').replace(/\s+/g,' ').slice(0,70),
        url:/^[\w.-]+\/[\w.-]+$/.test(s||'')?'https://github.com/'+s+'/pull/'+t.pr:null,at:Date.parse(t.merged)};
    });
  }
  return data;
}
// One build output, only while its task is still listed for that project.
function output(data,key,id,home){
  const p=data.projects.find(q=>q.key===key),item=p?.outputs?.find(o=>o.id===id);
  if(!item)return null;
  const bytes=require('./outbox').read(item.task,item.name,home);
  return bytes&&bytes.length===item.size?{data:bytes,type:item.type,name:item.name}:null;
}
module.exports={library,enrich,output,category,types};
