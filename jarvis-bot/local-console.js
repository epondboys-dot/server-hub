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
    return {user,channel,budget:cfg.AUTOPILOT_DAILY_CALLS,appId:cfg.BRIDGES_TEST_APP_ID};
  }
  const initial=scope();
  return async()=>{
    const {user,channel,budget,appId}=scope();
    if(channel!==initial.channel || user!==initial.user)throw Error('Scope changed');
    const state=JSON.parse(await fs.readFile(path.join(home,'hub/tasks/tasks.json'),'utf8'));
    if(!state?.tasks || typeof state.tasks!=='object' || Array.isArray(state.tasks))throw Error('No records');
    const pilot=require('./autopilot').create({state,projects:PROJECTS,isStale,savedOnly:true,save:()=>{throw Error('Read only');}});
    pilot.configureBudget(budget);
    const data=snapshot({projectAliases:NAME_OF,allTasks:()=>Object.values(state.tasks),autopilot:pilot},channel,user,Date.now(),true);
    require('./brain-library').enrich(data,Object.values(state.tasks),channel,state.specialists,null,appId,home);
    return {...data,agents:require('./specialists').analyze(Object.values(state.tasks),channel)};
  };
}

const maxAudio=2*1024*1024;
async function start({home=os.homedir(),read=reader(home),transcribe=transcribeBuffer,ttl=30*60000,remote}={}){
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
        'Content-Security-Policy':"default-src 'none'; connect-src 'self'; img-src blob:; media-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
        'Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(value);
    };
    const h=req.headers;
    const login=h['tailscale-user-login'];
    const isPage=req.method==='GET'&&req.url==='/';
    if(closed || Date.now()>=expires || h.host!==host || (h.origin && h.origin!==origin) ||
       (remote && (!login || login.length>254 || /[,\s]/.test(login))) ||
       (!isPage && h['sec-fetch-site'] && !['same-origin','none'].includes(h['sec-fetch-site'])))return send(403);
    if(isPage)return send(200,page,'text/html');
    if(remote&&req.method==='POST'&&req.url==='/pair'){
      if(h.origin!==origin||h['x-brain-pair']!=='1')return send(403);
      const entry=remote.access.issue(login);
      return entry?send(200,JSON.stringify(entry),'application/json'):send(429);
    }
    const auth=Buffer.from(h.authorization||'');
    const bearer=/^Bearer ([\w-]{43})$/.exec(h.authorization||'')?.[1];
    const current=()=>remote?.access.get(bearer,login);
    if(remote){
      if(!current())return send(401);
      if(req.method==='POST'&&req.url==='/lock'&&h.origin===origin){
        remote.access.revoke(bearer);return send(204);
      }
      if(!current().active)return send(403);
    }else if(auth.length!==expected.length || !timingSafeEqual(auth,expected))return send(401);
    const file=/^\/library\/([a-z0-9-]+)\/([a-f0-9]{64})$/.exec(req.url);
    if(req.method==='GET'&&file){
      const data=await read();
      if(closed||Date.now()>=expires||remote&&!current()?.active)return send(401);
      if(!data.projects.find(p=>p.key===file[1])?.library?.some(item=>item.id===file[2]))return send(404);
      const asset=require('./brain-library').library(file[1],home,file[2]);
      if(asset.fd===undefined)return send(404);
      const stream=require('node:fs').createReadStream(null,{fd:asset.fd,end:asset.size-1});
      res.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.size,'Cache-Control':'no-store',
        'Content-Disposition':'attachment','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});
      res.once('close',()=>stream.destroy());
      stream.on('error',()=>res.destroy()).on('data',()=>{
        if(closed||Date.now()>=expires||remote&&!current()?.active)res.destroy();
      }).pipe(res);
      return;
    }
    if(req.method==='GET' && req.url==='/snapshot'){
      const data=await read();
      if(Date.now()>=expires||closed||remote&&!current()?.active)return send(401);
      return send(200,JSON.stringify({...data,remainingMs:Math.min(expires,current()?.until??expires)-Date.now()}),'application/json');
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
      if(total!==size || closed || remote&&!current()?.active)return send(400);
      const signal=AbortSignal.any([abort.signal,lifetime.signal]);
      const text=safeTranscript(await transcribe(Buffer.concat(chunks),{short:true,signal}));
      if(text.length>240)return send(422);
      await read(); // A setting can change while Whisper is running.
      if(signal.aborted || closed || Date.now()>=expires || remote&&!current()?.active)return send(401);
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
    server.listen(remote?.port??0,'127.0.0.1',resolve);
  });
  host='127.0.0.1:'+server.address().port;
  origin=remote?.origin||'http://'+host;
  if(remote)host=new URL(origin).host;
  function close(){
    if(closed)return;
    closed=true;
    clearTimeout(timer);
    lifetime.abort();
    remote?.access.clear();
    server.close();
    server.closeAllConnections();
  }
  const timer=setTimeout(close,ttl);
  timer.unref();
  return {origin,key,close,port:server.address().port,onClose:fn=>server.once('close',fn)};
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
