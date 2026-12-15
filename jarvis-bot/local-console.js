'use strict';
// Foreground, local-only reader. Never import tasks.js (startup recovery mutates task state).
const http=require('node:http');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {PROJECTS,NAME_OF,isStale}=require('./project-catalog');
const {loadEnv}=require('./bot-settings');
const {snapshot}=require('./pocket');
const {transcribeBuffer,safeTranscript}=require('./voice-notes');

function reader(home=os.homedir()){
  const settings=path.join(home,'.jarvis-bot.env');
  function scope(){
    const cfg=loadEnv(settings,{required:true});
    const user=cfg.OWNER_DISCORD_ID?.split(',')[0].trim(),channel=cfg.JARVIS_CHANNEL_ID;
    if(![user,channel].every(id=>/^\d{17,20}$/.test(id)))throw Error('Configure an owner and HQ channel first');
    return {user,channel,budget:cfg.AUTOPILOT_DAILY_CALLS};
  }
  const initial=scope();
  return async()=>{
    const {user,channel,budget}=scope();
    if(channel!==initial.channel || user!==initial.user)throw Error('Scope changed');
    const state=JSON.parse(await fs.readFile(path.join(home,'hub/tasks/tasks.json'),'utf8'));
    if(!state?.tasks || typeof state.tasks!=='object' || Array.isArray(state.tasks))throw Error('No records');
    const pilot=require('./autopilot').create({state,projects:PROJECTS,isStale,savedOnly:true,save:()=>{throw Error('Read only');}});
    pilot.configureBudget(budget);
    return snapshot({projectAliases:NAME_OF,allTasks:()=>Object.values(state.tasks),autopilot:pilot},channel,user,Date.now(),true);
  };
}

const maxAudio=2*1024*1024;
async function start({read=reader(),transcribe=transcribeBuffer,ttl=30*60000}={}){
  const page=await fs.readFile(path.join(__dirname,'local-console.html'));
  const key=randomBytes(18).toString('base64url');
  const expires=Date.now()+ttl;
  const expected=Buffer.from('Bearer '+key);
  let origin,host,busy=false,closed=false;
  const lifetime=new AbortController();
  async function serve(req,res){
    const send=(status,value='',type='text/plain')=>{
      if(res.destroyed || res.writableEnded)return;
      res.writeHead(status,{
        'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
        'Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(value);
    };
    const h=req.headers;
    if(closed || Date.now()>=expires || h.host!==host || (h.origin && h.origin!==origin) ||
       (h['sec-fetch-site'] && !['same-origin','none'].includes(h['sec-fetch-site'])))return send(403);
    if(req.method==='GET' && req.url==='/')return send(200,page,'text/html');
    const auth=Buffer.from(h.authorization||'');
    if(auth.length!==expected.length || !timingSafeEqual(auth,expected))return send(401);
    if(req.method==='GET' && req.url==='/snapshot'){
      const data=await read();
      if(Date.now()>=expires)return send(401);
      return send(200,JSON.stringify({...data,remainingMs:expires-Date.now()}),'application/json');
    }
    if(req.method!=='POST' || req.url!=='/voice')return send(404);
    if(h.origin!==origin || !/^audio\/(?:webm|ogg|mp4)(?:;|$)/i.test(h['content-type']||''))return send(415);
    const size=Number(h['content-length']);
    if(!Number.isSafeInteger(size) || size<1 || size>maxAudio)return send(413);
    if(busy)return send(429);
    busy=true;
    const abort=new AbortController();
    res.once('close',()=>abort.abort());
    try{
      await read(); // Recheck the configured HQ owner before local transcription.
      const chunks=[];
      let total=0;
      for await(const chunk of req){
        total+=chunk.length;
        if(total>size)return send(413);
        chunks.push(chunk);
      }
      if(total!==size || closed)return send(400);
      const signal=AbortSignal.any([abort.signal,lifetime.signal]);
      const text=safeTranscript(await transcribe(Buffer.concat(chunks),{short:true,signal}));
      if(text.length>240)return send(422);
      await read(); // A setting can change while Whisper is running.
      if(signal.aborted || closed || Date.now()>=expires)return send(401);
      return send(200,JSON.stringify({text}),'application/json');
    }catch{return send(422);}
    finally{busy=false;}
  }
  const server=http.createServer({requestTimeout:20000,headersTimeout:10000},(req,res)=>{
    serve(req,res).catch(()=>{if(!res.headersSent)res.writeHead(503,{'Cache-Control':'no-store'});res.end();});
  });
  server.maxConnections=12;
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  host='127.0.0.1:'+server.address().port;
  origin='http://'+host;
  function close(){
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    lifetime.abort();
    server.close();
    server.closeAllConnections();
  }
  const timer=setTimeout(close,ttl);
  timer.unref();
  return {origin,key,close};
}

if(require.main===module){
  if(!process.stdout.isTTY || !process.stdin.isTTY){
    console.error('Run from a private interactive Mac terminal.');
    process.exitCode=1;
  }else start().then(({origin,key,close})=>{
    process.once('SIGINT',close);
    process.once('SIGTERM',close);
    process.once('SIGHUP',close);
    console.log('Open '+origin+' in a browser on this Mac. Session ends in 30 minutes or with Ctrl+C.');
    console.log('Private session code (keep out of chat and screenshots)  '+key);
  }).catch(()=>{console.error('Could not open the console. Check HQ settings and installation.');process.exitCode=1;});
}
module.exports={reader,start};
