'use strict';
// Only verified local project lookups use the dedicated researcher.
// A changed model or failed lookup falls back to the ordinary local agent.
const control=require('./repair-control');
function ready(cfg,check){
  return control.valid(cfg.OLLAMA_RESEARCH_MODEL)&&/^[a-f0-9]{64}$/.test(cfg.researchDigest)&&
    check?.model===cfg.OLLAMA_RESEARCH_MODEL&&check.digest===cfg.researchDigest&&
    Array.isArray(check.results)&&check.results.length===3&&check.results.every(r=>r?.passed===true);
}
function specialist(cfg){
  return {...cfg,OLLAMA_AGENT_MODEL:cfg.OLLAMA_RESEARCH_MODEL,verifiedResearch:true};
}
async function ask(cfg,check,request,{run=require('./local-agent').ask,failed=()=>{}}={}){
  if(ready(cfg,check)){
    const start=Date.now();
    try{
      cfg.researchSignal?.throwIfAborted();
      return await run(specialist(cfg),{...request,deadline:Math.min(request.deadline??Infinity,start+180000)});
    }catch{
      cfg.researchSignal?.throwIfAborted();
      failed({model:cfg.OLLAMA_RESEARCH_MODEL,ms:Date.now()-start,outcome:'error'});
      if(cfg.OLLAMA_AGENT_MODEL===cfg.OLLAMA_RESEARCH_MODEL)throw Error('Research revision unavailable.');
    }
  }
  return run(cfg,request);
}
module.exports={ready,specialist,ask};
