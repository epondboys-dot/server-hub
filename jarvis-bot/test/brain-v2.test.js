'use strict';
require('./isolate-home');
// Dec 15 (owner): 3D brain, remembered devices, Home Screen icon, read-only chat and spoken replies.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const brain=require('../brain-access');
const devices=require('../brain-devices');
const speech=require('../speech');

const tmp=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'brain-v2-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;};

test('remembered devices are hashed, bound to the Tailscale login, expire and can be forgotten',t=>{
  let time=1000;
  const file=path.join(tmp(t),'devices.json');
  const store=devices.create({file,days:7,now:()=>time});
  const writes=t.mock.method(fs,'writeFileSync');
  const a=store.issue('me@example.test','iPhone');
  const options=writes.mock.calls.at(-1).arguments[2];
  writes.mock.restore();
  assert.deepEqual(options,{mode:0o600,flag:'wx'});
  assert.match(a.key,/^[\w-]{43}$/);
  assert.equal(a.until,1000+7*86400000);
  assert.ok(!fs.readFileSync(file,'utf8').includes(a.key),'only a hash is stored');
  // Windows stat exposes writable/read-only, not POSIX owner/group permission bits.
  if(process.platform!=='win32')assert.equal((fs.statSync(file).mode&0o777),0o600);
  assert.ok(store.check(a.key,'me@example.test'));
  assert.equal(store.check(a.key,'other@example.test'),null);
  assert.equal(store.check('x'.repeat(43),'me@example.test'),null);
  assert.equal(store.check('short','me@example.test'),null);
  const b=store.issue('me@example.test','Mac');
  store.revoke(a.key);
  assert.equal(store.check(a.key,'me@example.test'),null);
  assert.ok(store.check(b.key,'me@example.test'));
  for(let i=0;i<devices.MAX_DEVICES+2;i++)store.issue('me@example.test');
  assert.equal(store.count(),devices.MAX_DEVICES);
  assert.equal(store.check(b.key,'me@example.test'),null,'oldest devices drop out');
  time+=8*86400000;
  assert.equal(store.count(),0);
  const c=store.issue('me@example.test');
  store.clear();
  assert.equal(store.check(c.key,'me@example.test'),null);
  assert.equal(devices.create({file,days:90}).days,30);
});

function client(service,host){
  return (route,{key='',method,login='me@example.test',headers={},body}={})=>new Promise((resolve,reject)=>{
    const h={Host:host,Origin:service.origin,'Tailscale-User-Login':login,'X-Brain-Pair':'1',...(key?{Authorization:'Bearer '+key}:{}),...headers};
    if(body!==undefined){h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(body);}
    const req=http.request({hostname:'127.0.0.1',port:service.port,path:route,headers:h,method:method||(body!==undefined||!['/','/snapshot','/manifest.webmanifest','/icon.png','/favicon.ico'].includes(route)?'POST':'GET')},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
    }).on('error',reject);
    req.end(body);
  });
}

test('a paired device can be remembered, resumes without a code, and close brain forgets it',async t=>{
  const dir=tmp(t);
  const store=devices.create({file:path.join(dir,'devices.json')});
  let service;
  const domain='jarvis.example.ts.net';
  const b=brain.create({owner:'me',channel:'hq',domain,port:0,devices:store,
    read:async()=>({projects:[]}),start:async opts=>service=await require('../local-console').start(opts)});
  t.after(()=>service?.close());
  assert.equal(await b.boot(),false,'no listener after a restart without remembered devices');
  assert.match(await b.command('Open my brain','me','hq'),/Remember this device/);
  const call=client(service,domain+':8443');
  const pair=JSON.parse((await call('/pair')).body);
  assert.equal((await call('/remember',{key:pair.key})).status,403,'not before HQ approval');
  assert.match(await b.command('pair brain '+pair.code,'me','hq'),/^Paired/);
  assert.equal((await call('/remember',{key:pair.key,headers:{'X-Brain-Pair':''}})).status,403);
  const remembered=await call('/remember',{key:pair.key,headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1)'}});
  assert.equal(remembered.status,200);
  const {device}=JSON.parse(remembered.body);
  assert.ok(store.check(device,'me@example.test'));
  assert.equal((await call('/resume',{headers:{'X-Brain-Device':device},login:'other@example.test'})).status,401);
  assert.equal((await call('/resume',{headers:{'X-Brain-Device':device,'X-Brain-Pair':''}})).status,403);
  const resumed=JSON.parse((await call('/resume',{headers:{'X-Brain-Device':device}})).body);
  assert.equal((await call('/snapshot',{key:resumed.key})).status,200,'resumed sessions are active at once');
  assert.equal((await call('/forget',{key:resumed.key,headers:{'X-Brain-Device':device}})).status,204);
  assert.equal(store.check(device,'me@example.test'),null);
  assert.equal((await call('/snapshot',{key:resumed.key})).status,401);
  // Remember again, then a restart (boot) reopens the listener; close brain forgets every device.
  const again=JSON.parse((await call('/pair')).body);
  await b.command('pair brain '+again.code,'me','hq');
  const second=JSON.parse((await call('/remember',{key:again.key})).body).device;
  service.close();
  await new Promise(r=>setTimeout(r,50));
  assert.equal(await b.boot(),true);
  const call2=client(service,domain+':8443');
  assert.equal((await call2('/resume',{headers:{'X-Brain-Device':second}})).status,200);
  assert.match(await b.command('close brain','me','hq'),/Forgot 1 remembered device/);
  assert.equal(store.count(),0);
});

test('the brain serves its Home Screen manifest and icon, chat and speech only to active sessions',async t=>{
  let asked=0,spoken=0,service;
  const gate=Promise.withResolvers();
  const domain='jarvis.example.ts.net';
  const b=brain.create({owner:'me',channel:'hq',domain,port:0,read:async()=>({projects:[],now:1}),
    ask:async(q,data,{signal})=>{asked++;assert.ok(signal);if(q==='slow')await gate.promise;return 'Answer to '+q;},
    speak:async text=>{spoken++;return Buffer.from('ID3'+text);},
    start:async opts=>service=await require('../local-console').start(opts)});
  t.after(()=>service?.close());
  await b.command('open my brain','me','hq');
  const call=client(service,domain+':8443');
  const page=await call('/');
  assert.match(page.headers['content-security-policy'],/manifest-src 'self'/);
  assert.match(page.body.toString(),/rel="manifest"/);
  const manifest=JSON.parse((await call('/manifest.webmanifest')).body);
  assert.equal(manifest.display,'standalone');
  const icon=await call('/icon.png');
  assert.equal(icon.headers['content-type'],'image/png');
  assert.deepEqual([...icon.body.subarray(1,4)].map(c=>String.fromCharCode(c)).join(''),'PNG');
  assert.equal((await call('/icon.png',{login:''})).status,403,'Tailscale identity still required');
  const pair=JSON.parse((await call('/pair')).body);
  const ask=(key,body)=>call('/ask',{key,body:JSON.stringify(body)});
  assert.equal((await ask(pair.key,{question:'hi'})).status,403,'not before approval');
  assert.equal((await ask(pair.key,{question:'maintenance'})).status,403);
  await b.command('pair brain '+pair.code,'me','hq');
  assert.match(JSON.parse((await ask(pair.key,{question:'maintenance'})).body).text,/No saved machine/);
  for(const question of ['cancel maintenance','confirm maintenance 12345678 backup checked']){
    const out=JSON.parse((await ask(pair.key,{question,spoken:true})).body);
    assert.match(out.text,/No action taken/);
    assert.doesNotMatch(out.text,/12345678/);
  }
  assert.equal(asked,0);
  assert.equal((await ask(pair.key,{question:''})).status,400);
  assert.equal((await ask(pair.key,{question:'x'.repeat(1001)})).status,400);
  assert.equal((await ask(pair.key,{question:'a minute of speech '.repeat(30).trim()})).status,200);
  assert.equal((await call('/ask',{key:pair.key,body:'{"question":"hi"}',headers:{Origin:'https://evil.example'}})).status,403);
  assert.deepEqual(JSON.parse((await ask(pair.key,{question:'What failed?'})).body),{text:'Answer to What failed?'});
  const slow=ask(pair.key,{question:'slow'});
  await new Promise(r=>setTimeout(r,30));
  assert.equal((await ask(pair.key,{question:'again'})).status,429);
  gate.resolve();
  assert.equal((await slow).status,200);
  const audio=await call('/speak',{key:pair.key,body:JSON.stringify({text:'Hello there'})});
  assert.equal(audio.status,200);
  assert.equal(audio.headers['content-type'],'audio/mpeg');
  assert.equal(audio.body.toString(),'ID3Hello there');
  assert.equal((await call('/speak',{key:pair.key,body:JSON.stringify({text:'x'.repeat(1501)})})).status,400);
  assert.equal(spoken,1);assert.equal(asked,3,'a busy request is refused before asking');
});

test('spoken text drops markup, links and say commands; voices resolve by name',()=>{
  assert.equal(speech.spokenText('**Done.** See [PR #12](https://github.com/x/y/pull/12) and `T42`.\n```js\nx()\n```\n- next: <https://x.y>'),
    'Done. See PR #12 and T42. next: a link');
  assert.doesNotMatch(speech.spokenText('[[rate 999]] hello [[volm 9]]'),/\[|\]/);
  assert.ok(speech.spokenText('One. '.repeat(300)).length<=601);
  assert.equal(speech.voiceId('Lewis'),'bm_lewis');
  assert.equal(speech.voiceId('bf_emma'),'bf_emma');
  assert.equal(speech.voiceId('robot'),null);
});

test('speech uses the local Kokoro voice when installed and the Mac voice otherwise',async t=>{
  const home=tmp(t),calls=[];
  const exec=async(file,args,{input}={})=>{
    calls.push([path.basename(file),args]);
    if(file.endsWith('python'))return Buffer.alloc(4000,1);
    if(file==='/usr/bin/say'){fs.writeFileSync(args[args.indexOf('-o')+1],'aiff');return Buffer.alloc(0);}
    return Buffer.alloc(900,2);
  };
  const mac=await speech.synthesize('Hello **there**',{home,exec,voice:'lewis'});
  assert.equal(mac.length,900);
  assert.deepEqual(calls.map(c=>c[0]),['say','ffmpeg']);
  assert.deepEqual(calls[0][1].slice(0,2),['-v','Daniel']);
  assert.equal(speech.engine(home),'mac');
  fs.mkdirSync(path.join(home,'hub/mlx/speech/bin'),{recursive:true});
  fs.writeFileSync(path.join(home,'hub/mlx/speech/bin/python'),'');
  fs.mkdirSync(path.join(home,'hub/mlx/models/kokoro-82m'),{recursive:true});
  fs.writeFileSync(path.join(home,'hub/mlx/models/kokoro-82m/config.json'),'{}');
  calls.length=0;
  await speech.synthesize('Hello',{home,exec,voice:'lewis'});
  assert.deepEqual(calls.map(c=>c[0]),['python','ffmpeg']);
  assert.equal(calls[0][1][1],'bm_lewis');
  assert.equal(speech.engine(home),'kokoro');
  await assert.rejects(speech.synthesize('``` ```',{home,exec}),/Nothing to say/);
});

test('voice replies: commands, one spoken reply after a voice note, and a quiet gap before speaking',async t=>{
  const file=path.join(tmp(t),'voice.json'),said=[];
  const v=require('../voice-replies').create({file,quietMs:20,attach:(data,name)=>({data,name}),
    synthesize:async(text,{voice})=>Buffer.from(voice+':'+text)});
  const sent=[];
  const channel={id:'hq',send:async m=>sent.push(m.files[0].data.toString())};
  assert.equal(v.command('what is the status',channel),undefined);
  v.after(channel,'Not spoken while voice is off.');
  await new Promise(r=>setTimeout(r,60));
  assert.equal(sent.length,0);
  assert.equal(v.command('say that',channel),null);
  await new Promise(r=>setTimeout(r,30));
  assert.deepEqual(sent,['bm_george:Not spoken while voice is off.']);
  v.once('hq');
  v.after(channel,'Planning T80…');v.after(channel,'Here is the plan.');
  await new Promise(r=>setTimeout(r,80));
  assert.deepEqual(sent.slice(1),['bm_george:Here is the plan.'],'only the last reply after the quiet gap');
  v.after(channel,'Once only.');
  await new Promise(r=>setTimeout(r,60));
  assert.equal(sent.length,2);
  assert.match(v.command('Voice lewis',channel),/lewis/);
  assert.match(v.command('Jarvis, voice on.',channel),/Voice on/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{on:true,voice:'bm_lewis'});
  assert.match(v.command('voice robot',channel),/don't have that voice/);
  assert.match(v.command('voice status',channel),/on · lewis/);
  assert.match(v.command('stop talking',channel),/Voice off/);
  const reloaded=require('../voice-replies').create({file,attach:()=>null,synthesize:async()=>Buffer.alloc(1)});
  assert.deepEqual(reloaded.state(),{on:false,voice:'bm_lewis'});
});

test('brain chat answers from the snapshot with the local model, thinking off, and strips reasoning',async()=>{
  const data={now:Date.UTC(2026,11,15,22),budget:'3/12',activity:'Codex build',
    projects:[{key:'all',view:['Owner HQ','1 project to review','Retro · T76']},
      {key:'retro',name:'Retro',view:['Needs attention','Retro · T76','Check it.',['T76','Check failed','Layout']],
        work:[['T81','Codex','Build / review']],faults:[['T76','Failed']],events:[[Date.UTC(2026,11,15,21),'Retro','T76','Check failed']],
        library:[{name:'Lobby.png'}],helpers:['layout']}],
    agents:[{key:'hub',current:{passed:5,total:6},previous:{passed:3,total:4}}]};
  const text=require('../brain-chat').digest(data);
  for(const part of ['## Retro (retro)','T76 · Check failed · Layout','Working now: T81 · Codex','Check issue: T76 · Failed','Lobby.png','5 of 6 builds','Jarvis is busy with: Codex build'])
    assert.ok(text.includes(part),part);
  let body;
  const post=async(cfg,b)=>{body=b;return {ok:true,json:async()=>({message:{content:'<think>hmm</think> Retro T76 failed its layout check.'}})};};
  const answer=await require('../brain-chat').answer('What failed?',data,{cfg:{OLLAMA_MODEL:'qwen4:35b-a3b'},post});
  assert.equal(answer,'Retro T76 failed its layout check.');
  assert.equal(body.model,'qwen4:35b-a3b');
  assert.equal(body.think,false);
  assert.match(body.messages[0].content,/cannot run, approve, merge/);
  assert.match(body.messages[1].content,/Question: What failed\?$/);
  await assert.rejects(require('../brain-chat').answer('x',data,{cfg:{},post}),/No local model/);
});

test('the 3D page keeps one script, its question helpers and no outside resources',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  assert.equal(html.split('<script').length,2);
  assert.doesNotMatch(html,/<script[^>]+src=/);
  assert.doesNotMatch(html.replace(/https:\/\/app\.base44\.com/g,''),/(?:src|href)=["']https?:/);
  assert.match(html,/getContext\('webgl2'/);
  assert.match(html,/function questionView\(/);
  assert.match(html,/X-Brain-Device/);
});

test('brain voice questions run up to a minute and say why nothing usable was heard',async t=>{
  const fsx=require('node:fs'),osx=require('node:os'),pathx=require('node:path');
  const home=fsx.mkdtempSync(pathx.join(osx.tmpdir(),'brain-voice-'));
  t.after(()=>fsx.rmSync(home,{recursive:true,force:true}));
  const answers=['','How is X three doing?','x'.repeat(1001),'What failed in Retro today and what should I look at first?'];
  const seen=[];
  const {origin,key,close}=await require('../local-console').start({read:async()=>({projects:[]}),
    transcribe:async(buf,opts)=>{seen.push(opts);return answers.shift();}});
  t.after(close);
  const send=(size=10)=>fetch(origin+'/voice',{method:'POST',body:Buffer.alloc(size,1),
    headers:{Authorization:'Bearer '+key,Origin:origin,'Content-Type':'audio/mp4'}});
  for(const reason of ['empty','excluded','long']){
    const r=await send();
    assert.equal(r.status,422);
    assert.deepEqual(await r.json(),{reason});
  }
  assert.deepEqual(await (await send(3*1024*1024)).json(),{text:'What failed in Retro today and what should I look at first?'},'a minute of iPhone audio fits');
  assert.equal(seen[0].seconds,62);assert.equal(seen[0].raw,true);assert.equal(seen[0].short,true);
  assert.equal((await send(9*1024*1024)).status,413);
});
test('brain chat keeps characters split across request chunks',async t=>{
  let got;
  const {origin,key,close}=await require('../local-console').start({read:async()=>({projects:[]}),ask:async q=>{got=q;return 'ok';}});
  t.after(close);
  const question='Wie läuft’s mit X3? “Schnell” 🚀 '.repeat(20).trim();
  const body=Buffer.from(JSON.stringify({question}));
  const http=require('node:http'),u=new URL(origin);
  const status=await new Promise((resolve,reject)=>{
    const req=http.request({hostname:u.hostname,port:u.port,path:'/ask',method:'POST',headers:{Authorization:'Bearer '+key,Origin:origin,
      'Content-Type':'application/json','Content-Length':body.length}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject);
    const cut=body.indexOf(Buffer.from('🚀'))+2;
    req.write(body.subarray(0,cut));setTimeout(()=>req.end(body.subarray(cut)),20);
  });
  assert.equal(status,200);
  assert.equal(got,question);
});
