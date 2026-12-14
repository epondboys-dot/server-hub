'use strict';
// Verify the requested model before sending any context. Never follow a
// redirect from the loopback server. Repeat verification on every retry.
async function post(cfg,body,timeout=120000,request=fetch){
  const host=cfg.OLLAMA_URL||'http://127.0.0.1:11434';
  const {model}=body;
  if(!/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host) ||
    typeof model!=='string'||!/^[\w./:-]+$/.test(model)||/cloud/i.test(model))
    throw Error('Installed local model required.');
  const base={method:'POST',redirect:'error',headers:{'Content-Type':'application/json'}};
  const response=await request(host+'/api/show',{...base,body:JSON.stringify({model}),signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Could not verify installed local model.');
  const info=await response.json();
  if(!info?.details?.family||info.remote_host||info.remote_model)throw Error('Installed local weights required.');
  return request(host+'/api/chat',{...base,body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
}
module.exports={post};
