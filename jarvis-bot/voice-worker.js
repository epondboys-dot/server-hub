'use strict';
// Dec 16 (owner): the voice agent keeps Whisper (hearing) and Kokoro (speaking) loaded in long-running Python workers,
// so a brain question or a spoken reply takes a second or two instead of ~10 s of model loading per call. A worker
// answers one JSON request per line, in order. A stuck or crashed worker is killed and starts again on the next request.
const {spawn}=require('node:child_process');
const readline=require('node:readline');

const lastLine=text=>String(text||'').trim().split('\n').filter(Boolean).pop()?.trim().slice(0,160)||'';

function create({name,command,args=[],env,readyMs=180000,spawnImpl=spawn,now=Date.now}){
  let child=null,ready=null,queue=Promise.resolve(),seq=0;
  const waiting=new Map();
  const info={name,state:'stopped',pid:null,since:0,starts:0,served:0,failed:0,lastError:null};
  const failAll=error=>{for(const w of waiting.values())w.reject(error);waiting.clear();};

  function start(){
    if(ready)return ready;
    info.state='starting';info.starts++;
    const c=child=spawnImpl(command,args,{env,stdio:['pipe','pipe','pipe']});
    info.pid=c.pid??null;
    let stderr='';
    c.stderr?.on('data',d=>{stderr=(stderr+d).slice(-4000);});
    c.stdin?.on('error',()=>{});
    ready=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{reject(Error(name+' took too long to load'));stop('took too long to load');},readyMs);
      timer.unref?.();
      readline.createInterface({input:c.stdout,crlfDelay:Infinity}).on('line',line=>{
        let message;
        try{message=JSON.parse(line);}catch{return;}
        if(message?.ready){clearTimeout(timer);info.state='ready';info.since=now();resolve();return;}
        const w=waiting.get(message?.id);
        if(!w)return;
        waiting.delete(message.id);
        if(message.error)w.reject(Error(String(message.error)));else w.resolve(message);
      });
      c.on('error',error=>{clearTimeout(timer);reject(error);});
      c.on('exit',()=>{
        clearTimeout(timer);
        const why=Error(name+' stopped'+(lastLine(stderr)?': '+lastLine(stderr):''));
        if(child===c){child=null;ready=null;info.state='stopped';info.pid=null;info.lastError=why.message;}
        reject(why);failAll(why);
      });
    });
    ready.catch(()=>{});
    return ready;
  }

  function stop(reason='stopped'){
    const c=child;
    child=null;ready=null;info.state='stopped';info.pid=null;
    if(c){try{c.kill('SIGKILL');}catch{/* already gone */}}
    failAll(Error(name+' '+reason));
  }

  // One request at a time; the timeout starts once the model is loaded.
  function request(payload,{timeout=60000,signal}={}){
    const run=async()=>{
      if(signal?.aborted)throw Error('cancelled');
      // Dec 16: a heat emergency stops voice until the owner resumes (heat-guard.js).
      if(require('./heat-guard').blocks('voice'))throw Error(require('./heat-guard').COOLING);
      await start();
      const c=child,id=++seq;
      return new Promise((resolve,reject)=>{
        const done=(ok,value)=>{
          clearTimeout(timer);signal?.removeEventListener('abort',abort);
          if(ok){info.served++;resolve(value);}else{info.failed++;info.lastError=value.message;reject(value);}
        };
        const timer=setTimeout(()=>{waiting.delete(id);done(false,Error(name+' timed out'));stop('timed out');},timeout);
        timer.unref?.();
        // The worker finishes the current job either way; the caller just stops waiting for it.
        const abort=()=>{waiting.delete(id);clearTimeout(timer);reject(Error('cancelled'));};
        signal?.addEventListener('abort',abort,{once:true});
        waiting.set(id,{resolve:v=>done(true,v),reject:e=>done(false,e)});
        c.stdin.write(JSON.stringify({...payload,id})+'\n');
      });
    };
    const result=queue.then(run,run);
    queue=result.catch(()=>{});
    return result;
  }

  return {request,start,stop,info:()=>({...info,running:Boolean(child)})};
}

module.exports={create,lastLine};
