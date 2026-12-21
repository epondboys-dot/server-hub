'use strict';

const {createHash}=require('node:crypto');
const {NAME_OF}=require('./project-catalog');
const {mayLearn}=require('./training');
const {heldOut}=require('./model-bakeoff');
const {verified}=require('./repair-evidence');
const {shortlist,candidates}=require('./local-planning');

const hash=value=>createHash('sha256').update(value).digest('hex');
const identity=t=>hash(JSON.stringify([t.id,t.repo,t.created,t.request,t.plannedOn]));
const fileKey=(key,file)=>hash(key+'\n'+file);
function eligible(t){
  return t?.kind==='plan' && t.profile==='owner' && t.machine==='jarvis' &&
    ['claude','codex'].includes(t.agent) && Object.hasOwn(NAME_OF,t.repo) &&
    !t.dismissed && !t.cancelRequested && !t.multiProject && !t.autopilot &&
    /^T\d+$/.test(t.id) && !heldOut({meta:{task:t.id}}) && typeof t.request==='string' &&
    t.request.trim() && t.request.length<=1500 && mayLearn(t);
}
function pending(t,agents){
  if(!eligible(t)||t.status!=='planned'||t.approved||t.queued||t.base||t.files?.length||t.blindDraft)return false;
  const agent=agents[NAME_OF[t.repo]+'-plans'];
  return agent?.status==='shadow'&&agent.job==='plans'&&agent.project===NAME_OF[t.repo] &&
    agent.approvedAt>0 && Date.parse(t.created)>=agent.approvedAt;
}
function tag(cfg){
  const model=cfg.OLLAMA_AGENT_MODEL||cfg.OLLAMA_MODEL;
  return typeof model==='string'&&/^[\w./:-]{1,100}$/.test(model)&&!/cloud/i.test(model)&&mayLearn({text:model})?model:null;
}

// A prediction is sealed while the paid plan waits for approval. No plan, diff,
// example or other project is available to the model. Keep no generated prose.
async function attempt({tasks,agents,cfg,tree,save,signal,active,record=()=>{},ask=shortlist,now=Date.now}){
  const model=tag(cfg);
  if(!model||!active()||signal.aborted)return false;
  const t=tasks.find(t=>pending(t,agents)&&/^[0-9a-f]{7,40}(?: |$)/.test(t.plannedOn));
  if(!t)return false;
  const key=identity(t),ref=t.plannedOn.split(' ')[0];
  const row={key,model,at:now(),outcome:'unavailable'};
  try{
    const {sha,files}=tree(t.repo,ref);
    if(!/^[a-f0-9]{40}$/.test(sha)||!sha.startsWith(ref))throw Error('Invalid revision');
    row.sha=sha;
    const options=candidates(files,t.request).filter(f=>mayLearn({text:f}));
    if(options.length){
      const start=now();
      let result;
      try{result=await ask(cfg,t.request,options,signal);}
      finally{
        record({id:t.id,repo:t.repo,kind:'draft',agent:'local',machine:'jarvis',model,
          ms:now()-start,cost:0,tokens:result?.tokens||null});
      }
      if(result?.model===model&&Array.isArray(result.files)&&result.files.length<=5&&
          result.files.every(f=>options.includes(f))){
        row.picks=[...new Set(result.files)].map(f=>fileKey(key,f));
        row.outcome=row.picks.length?'draft':'abstained';
      }
    }
  }catch{/* Missing checkout, malformed response or timeout. Never log the source. */}
  if(active()&&!signal.aborted&&tag(cfg)===model&&pending(t,agents)&&identity(t)===key){
    t.blindDraft=row;
    try{
      if(!save())throw Error('Draft save refused');
    }catch(error){
      delete t.blindDraft;
      throw error;
    }
  }
  return true;
}

function scores(tasks,project,model){
  const s={waiting:0,unavailable:0,abstained:0,excluded:0,graded:0,hit:0,picks:0,matched:0,actual:0};
  for(const t of tasks){
    const d=t.blindDraft;
    if(!d||!model||d.model!==model||NAME_OF[t.repo]!==project||!eligible(t)||d.key!==identity(t))continue;
    if(d.outcome==='unavailable'){s.unavailable++;continue;}
    if(d.outcome==='abstained'){s.abstained++;continue;}
    if(d.outcome!=='draft'||!d.picks?.length)continue;
    if(['planned','working','pushed'].includes(t.status)){s.waiting++;continue;}
    if(!verified(t)||!t.files?.length||t.files.length>=60||d.sha!==t.base||
       !mayLearn({text:JSON.stringify(t.files)})){s.excluded++;continue;}
    const actual=new Set(t.files.map(f=>fileKey(d.key,f)));
    const hits=d.picks.filter(k=>actual.has(k)).length;
    s.graded++;s.hit+=Number(hits>0);s.picks+=d.picks.length;s.matched+=hits;s.actual+=actual.size;
  }
  return s;
}
function report(s){
  if(!s||!Object.values(s).some(Boolean))return '';
  return ' - blind file drafts: '+s.waiting+' waiting, '+s.abstained+' abstained, '+s.unavailable+' unavailable, '+s.excluded+' excluded'+
    (s.graded?', overlap on '+s.hit+'/'+s.graded+' verified tasks, '+s.matched+'/'+s.picks+' picks correct, '+s.matched+'/'+s.actual+' changed files found':'');
}
module.exports={attempt,scores,report,tag};
