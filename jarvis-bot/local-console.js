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
    const scan=require('./software-updates').last(path.join(home,'hub','software-updates'));
    return {...data,maintenance:require('./machine-maintenance').dashboard(null,scan),
      agents:require('./specialists').analyze(Object.values(state.tasks),channel)};
  };
}

// Dec 15 (owner): brain questions can run a minute (was 15 seconds).
const maxAudio=8*1024*1024,QUESTION_SECONDS=62,QUESTION_CHARS=1000;
// Dec 15 (owner): the brain is a full-screen 3D view that can be added to the Home Screen, remembers a paired device
// for a few days, answers read-only questions with the local model and can speak its answers.
const icons={'/icon.png':180,'/icon-512.png':512,'/favicon.ico':180};
function manifest(){
  return JSON.stringify({name:'Jarvis',short_name:'Jarvis',start_url:'/',scope:'/',display:'standalone',
    background_color:'#02060f',theme_color:'#02060f',
    icons:[{src:'/icon.png',sizes:'180x180',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]});
}
async function readJson(req,limit=4096){
  const size=Number(req.headers['content-length']);
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||!Number.isSafeInteger(size)||size<2||size>limit)return null;
  // Join bytes before decoding so a character split across chunks survives.
  const chunks=[];let total=0;
  for await(const chunk of req){total+=chunk.length;if(total>limit)return null;chunks.push(chunk);}
  try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}catch{return null;}
}
async function start({home=os.homedir(),read=reader(home),transcribe=transcribeBuffer,ttl=30*60000,remote,ask,speak,deskRead}={}){
  const template=await fs.readFile(path.join(__dirname,'local-console.html'),'utf8');
  const uiRevision=require('node:crypto').createHash('sha256').update(template).digest('hex').slice(0,16);
  const page=template.replace('__BRAIN_REVISION__',uiRevision);
  let searching=false;
  const key=randomBytes(18).toString('base64url');
  let expires=Date.now()+ttl;
  const expected=Buffer.from('Bearer '+key);
  let deskBusy=false;
  let origin,host,busy=false,closed=false,asking=false,speaking=false;
  const lifetime=new AbortController();
  ask=remote?.ask||ask;speak=remote?.speak||speak;
  async function serve(req,res){
    const send=(status,value='',type='text/plain')=>{
      if(res.destroyed || res.writableEnded)return;
      res.writeHead(status,{
        'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; connect-src 'self'; img-src 'self' blob:; media-src blob:; manifest-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Permissions-Policy':'microphone=(self), camera=(), geolocation=()',
        'Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(value);
    };
    const binary=(type,value)=>{
      if(res.destroyed || res.writableEnded)return;
      res.writeHead(200,{'Content-Type':type,'Content-Length':value.length,'Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
      res.end(value);
    };
    const h=req.headers;
    const login=h['tailscale-user-login'];
    const isPage=req.method==='GET'&&req.url==='/';
    const isStatic=req.method==='GET'&&(req.url==='/manifest.webmanifest'||req.url in icons);
    if(closed || Date.now()>=expires || h.host!==host || (h.origin && h.origin!==origin) ||
       (remote && (!login || login.length>254 || /[,\s]/.test(login))) ||
       (!isPage && !isStatic && h['sec-fetch-site'] && !['same-origin','none'].includes(h['sec-fetch-site'])))return send(403);
    if(isPage)return send(200,page,'text/html');
    if(req.url==='/manifest.webmanifest'&&isStatic)return send(200,manifest(),'application/manifest+json');
    if(isStatic)return binary('image/png',require('./brain-icon').png(icons[req.url]));
    const sameTab=h.origin===origin&&h['x-brain-pair']==='1';
    if(remote&&req.method==='POST'&&req.url==='/pair'){
      if(!sameTab)return send(403);
      const entry=remote.access.issue(login);
      return entry?send(200,JSON.stringify(entry),'application/json'):send(429);
    }
    if(remote?.devices&&req.method==='POST'&&req.url==='/resume'){
      if(!sameTab)return send(403);
      if(!remote.devices.check(h['x-brain-device'],login))return send(401);
      const entry=remote.access.grant(login);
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
      if(req.method==='POST'&&req.url==='/forget'&&h.origin===origin){
        remote.devices?.revoke(h['x-brain-device']);remote.access.revoke(bearer);return send(204);
      }
      if(!current().active)return send(403);
      if(req.method==='POST'&&req.url==='/remember'){
        if(!sameTab||!remote.devices)return send(403);
        const label=/iPhone|iPad|Android|Macintosh|Windows|Linux/.exec(h['user-agent']||'')?.[0]?.replace('Macintosh','Mac')||'Device';
        const device=remote.devices.issue(login,label);
        extend(device.until);
        return send(200,JSON.stringify({device:device.key,until:device.until}),'application/json');
      }
    }else if(auth.length!==expected.length || !timingSafeEqual(auth,expected))return send(401);
    const live=()=>!closed&&Date.now()<expires&&(!remote||current()?.active);
    if(req.method==='POST'&&req.url==='/library-search'){
      if(h.origin!==origin)return send(403);
      const body=await readJson(req,512);
      if(!body||Object.keys(body).length!==2||typeof body.query!=='string'||body.query.length>80||
        body.query.trim().length<3||body.query.trim().split(/\s+/).length>8||/[\x00-\x1f]/.test(body.query)||
        !['','x3','sixes','retro','hub','crease','trading'].includes(body.project))return send(400);
      if(searching)return send(429);
      searching=true;
      try{
        const view=await read();
        if(!live()||!view.libraryCatalog?.docs)return send(403);
        const scope={};
        for(const {key} of view.projects){
          if((!body.project||key===body.project)&&Array.isArray(view.libraryCatalog.docs[key]))
            scope[key]=view.libraryCatalog.docs[key];
        }
        if(body.project&&!scope[body.project])return send(403);
        const docs=require('./knowledge').libraryMatches(body.query,scope);
        if(!live())return send(403);
        return send(200,JSON.stringify({docs}),'application/json');
      }catch{return send(503);}
      finally{searching=false;}
    }
    if(req.method==='POST'&&req.url==='/desk'){
      if(h.origin!==origin)return send(403);
      const body=await readJson(req);
      if(!body||Object.keys(body).length!==1||!['status','report','research'].includes(body.view))return send(400);
      if(deskBusy)return send(429);
      deskBusy=true;
      try{
        const inScope=async()=> (await read()).projects?.some(p=>p.key==='trading')&&live();
        if(!await inScope())return send(403);
        const result=await (deskRead?deskRead(body.view):require('./desk').brainRead(loadEnv(path.join(home,'.jarvis-bot.env'),{required:true}),body.view,undefined,body.view==='research'));
        if(!await inScope())return send(403);
        const text=typeof result==='string'?result:result.text;
        const panel=body.view==='research'&&result.panel;
        return send(200,JSON.stringify({text:text.replaceAll('**','').slice(0,4000),...(panel?{panel}:{})}),'application/json');
      }catch{return send(503);}
      finally{deskBusy=false;}
    }
    if(req.method==='POST'&&req.url==='/ask'){
      if(!ask||h.origin!==origin)return send(404);
      const body=await readJson(req,8192);
      const question=typeof body?.question==='string'?body.question.trim():'';
      if(!question||question.length>QUESTION_CHARS||/[\x00-\x1f]/.test(question))return send(400);
      if(asking)return send(429);
      asking=true;
      const abort=new AbortController();
      res.once('close',()=>abort.abort());
      try{
        const data=await read();
        if(!live())return send(401);
        const out=require('./machine-maintenance').brainAnswer(question,data.maintenance)??
          await ask(question,data,{spoken:body.spoken===true,signal:AbortSignal.any([abort.signal,lifetime.signal])});
        if(!live())return send(401);
        // A conversational answer plus, when it was shortened, the full reply for "Details" (Dec 16).
        const reply=out&&typeof out==='object'?out:{text:out};
        const full=String(reply.full||'');
        return send(200,JSON.stringify({text:String(reply.text||'').slice(0,1500),...(full&&full!==reply.text?{full:full.slice(0,4000)}:{})}),'application/json');
      }catch{return send(503);}
      finally{asking=false;}
    }
    if(req.method==='POST'&&req.url==='/speak'){
      if(!speak||h.origin!==origin)return send(404);
      const body=await readJson(req,8192);
      const text=typeof body?.text==='string'?body.text.trim():'';
      if(!text||text.length>1500)return send(400);
      if(speaking)return send(429);
      speaking=true;
      const abort=new AbortController();
      res.once('close',()=>abort.abort());
      try{
        await read();
        if(!live())return send(401);
        const audio=await speak(text,{signal:AbortSignal.any([abort.signal,lifetime.signal])});
        if(!live()||!Buffer.isBuffer(audio)||!audio.length)return send(503);
        return binary('audio/mpeg',audio);
      }catch{return send(503);}
      finally{speaking=false;}
    }
    // Dec 16: build outputs (the files a finished task left for `files T<n>`), downloaded only, never run as a page.
    const made=/^\/outputs\/([a-z0-9-]+)\/([a-f0-9]{64})$/.exec(req.url);
    if(req.method==='GET'&&made){
      const data=await read();
      if(closed||Date.now()>=expires||remote&&!current()?.active)return send(401);
      const out=require('./brain-library').output(data,made[1],made[2],home);
      if(!out)return send(404);
      res.writeHead(200,{'Content-Type':out.type,'Content-Length':out.data.length,'Cache-Control':'no-store',
        'Content-Disposition':'attachment','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});
      return res.end(out.data);
    }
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
      return send(200,JSON.stringify({...data,uiRevision,deskUrl:require('./desk').PHONE_URL,remainingMs:Math.min(expires,current()?.until??expires)-Date.now()}),'application/json');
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
      // Say why nothing usable came back, so the page can tell the owner what to do.
      const why=reason=>send(422,JSON.stringify({reason}),'application/json');
      let heard;
      try{heard=String(await transcribe(Buffer.concat(chunks),{short:true,seconds:QUESTION_SECONDS,signal,raw:true})||'').trim();}
      catch{if(signal.aborted)throw Error('cancelled');return why('failed');}
      if(!heard)return why('empty');
      let text;
      try{text=safeTranscript(heard);}catch{return why('excluded');}
      if(text.length>QUESTION_CHARS)return why('long');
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
  // setTimeout holds at most about 24.8 days; remembered devices last up to 30, so re-arm in steps.
  let timer;
  function arm(){
    clearTimeout(timer);
    const left=expires-Date.now();
    timer=setTimeout(()=>Date.now()>=expires?close():arm(),Math.max(0,Math.min(left,20*86400000)));
    timer.unref?.();
    timer.unref();
  }
  function extend(until){
    if(closed||!Number.isFinite(until)||until<=expires)return;
    expires=until;arm();
  }
  arm();
  return {origin,key,close,extend,port:server.address().port,onClose:fn=>server.once('close',fn)};
}

if(require.main===module){
  if(!process.stdout.isTTY || !process.stdin.isTTY){
    console.error('Run from a private interactive Mac terminal.');
    process.exitCode=1;
  }else start({ask:require('./brain-chat').localAnswer(),speak:(text,opts)=>require('./speech').synthesize(text,opts)}).then(({origin,key,close})=>{
    process.once('SIGINT',close);
    process.once('SIGTERM',close);
    process.once('SIGHUP',close);
    console.log('Open '+origin+' in a browser on this Mac. Session ends in 30 minutes or with Ctrl+C.');
    console.log('Private session code (keep out of chat and screenshots)  '+key);
  }).catch(()=>{console.error('Could not open the console. Check HQ settings and installation.');process.exitCode=1;});
}
module.exports={reader,start};
