'use strict';
// Check installed weights before sending any Discord context, including staff names.
async function chat(cfg,body,timeout,request=fetch) {
  const host=cfg.OLLAMA_URL || 'http://127.0.0.1:11434';
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host) || /cloud/i.test(body.model)) throw Error('X3 requires local Ollama.');
  const post=async(route,data,ms)=>{
    const res=await request(host+'/api/'+route,{method:'POST',redirect:'error',signal:AbortSignal.timeout(ms),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    if (!res.ok) throw Error('Local model unavailable.');
    return res.json();
  };
  const info=await post('show',{model:body.model},5000);
  if (info.remote_host || info.remote_model || !info.details?.family) throw Error('X3 requires installed local weights.');
  const result=await post('chat',body,timeout);
  return result.message?.content;
}
module.exports={chat};
