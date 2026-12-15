'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {NAME_OF}=require('./project-catalog');
const types={mp4:'video/mp4',webm:'video/webm',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',pdf:'application/pdf',txt:'text/plain',md:'text/plain'};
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
      if(!st.isFile()||st.nlink!==1||!st.size||st.size>(type.startsWith('video')?128:8)*1048576)continue;
      const id=createHash('sha256').update(JSON.stringify([key,name,st.dev,st.ino,st.size,st.ctimeMs])).digest('hex');
      if(!wanted)items.push({id,name,type,size:st.size});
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
function enrich(data,rows,channel,profiles=[],live,appId,home,building){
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
  }
  return data;
}
module.exports={library,enrich};
