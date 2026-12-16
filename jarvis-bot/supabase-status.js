'use strict';
// Dec 16 (owner): is a project's Supabase backend running or paused? Retro's "rewind-arcade" backend pauses on the free
// plan after a quiet week, and then Retro's tests fail. This checks the public health endpoint with the project's
// publishable key only (SUPABASE_RETRO_URL, SUPABASE_RETRO_KEY). No Supabase account token is stored on Jarvis, so
// Jarvis can see the state but can't restore or change the project; restoring is done in the Supabase dashboard.
const PROJECTS=[{key:'retro',name:'rewind-arcade',url:'SUPABASE_RETRO_URL',apikey:'SUPABASE_RETRO_KEY'}];
const validUrl=u=>/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(String(u||''));

function create({request=fetch,now=Date.now}={}){
  const state={};
  async function check(cfg={}){
    const out=[];
    for(const p of PROJECTS){
      const url=cfg[p.url],key=cfg[p.apikey];
      if(!validUrl(url)||!key){continue;}
      let result;
      try{
        const r=await request(url+'/auth/v1/health',{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(10000)});
        result=r.ok?'running':r.status===540||r.status===503?'paused':'down ('+r.status+')';
      }catch{result='paused or offline';} // a paused free project stops answering altogether
      const prior=state[p.key];
      state[p.key]={key:p.key,name:p.name,state:result,checked:now(),since:prior?.state===result?prior.since:now(),
        dashboard:'https://supabase.com/dashboard/project/'+url.slice(8,28)};
      out.push({...state[p.key],changed:Boolean(prior&&prior.state!==result)});
    }
    return out;
  }
  const text=list=>list.length?list.map(s=>'**Supabase '+s.name+'** ('+s.key+'): '+s.state+
    (s.state==='running'?'.':'. Restore it in the dashboard: <'+s.dashboard+'>. Free projects pause after about a week without use.')).join('\n')
    :'No Supabase projects are set up for checks. Set SUPABASE_RETRO_URL and SUPABASE_RETRO_KEY (the publishable key) in Jarvis\'s settings.';
  return {check,text,get:key=>state[key]||null,all:()=>Object.values(state)};
}
let shared=null;
module.exports={create,shared:()=>shared||=create(),PROJECTS,validUrl};
