'use strict';
// Stage 3 of the Autopilot review: Jarvis's local model as a first-pass bug finder. Free, informational only.
// Measured Dec 16 (review-eval.js, 11 real hub commits + one injected bug each): it cleared 10/11 clean
// commits and flagged 4/11 bugs, 3 at the right line. A local BUG is worth reading; a local CLEAR proves little.
const chat=require('./local-chat'),heat=require('./heat-guard');
function create({cfg,allowed=()=>true,post=chat.post,long=false,observe=()=>{},level=()=>heat.currentLevel({cfg})}){
  return async prompt=>{
    const model=cfg.OLLAMA_AGENT_MODEL||cfg.OLLAMA_MODEL;
    if(!model || !allowed() || await level().catch(()=>3)>0)return '';
    const res=await post(cfg,{model,stream:false,think:false,keep_alive:'30m',
      options:{temperature:0.1,num_predict:long?4096:260,num_ctx:16384},
      messages:[{role:'system',content:'You review code changes. Answer in exactly the format the request asks for.'},
        {role:'user',content:prompt}]},long?240000:120000);
    if(!res.ok){observe('request failed');return '';}
    const body=await res.json();
    if(body?.error||body?.done===false){observe('request failed');return '';}
    if(body?.done_reason==='length'){observe('token limit');return '';}
    const text=String(body?.message?.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
    if(!text || /<\/?think>/i.test(text)){observe('no answer');return '';}
    observe('answered');
    return text;
  };
}
module.exports={create};
