'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {reader,start}=require('../local-console');

function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-console-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const channel='1'.repeat(18),user='2'.repeat(18);
  const config=path.join(home,'.jarvis-bot.env');
  fs.writeFileSync(config,'OWNER_DISCORD_ID='+user+'\nJARVIS_CHANNEL_ID='+channel+'\nAUTOPILOT_DAILY_CALLS=7\nDISCORD_BOT_TOKEN=PRIVATE');
  fs.mkdirSync(path.join(home,'hub/tasks'),{recursive:true});
  const file=path.join(home,'hub/tasks/tasks.json');
  const base={kind:'plan',profile:'owner',repo:'server-hub',channel,request:'PRIVATE',status:'planned',created:new Date().toISOString()};
  const state={tasks:{T1:{...base,id:'T1'},T2:{...base,id:'T2',channel:'other'},T3:{...base,id:'T3',profile:'bridges-founders'}},
    autopilot:{jobs:{hub:{name:'hub',repo:'server-hub',user,channel,goal:'PRIVATE',inFlight:true,until:Date.now()+60000}}}};
  fs.writeFileSync(file,JSON.stringify(state));
  return {read:reader(home),file,config,state};
}

test('saved records stay read only and follow owner settings without loading bot startup',async t=>{
  const {read,file,config,state}=fixture(t);
  const data=await read();
  assert.match(JSON.stringify(data),/Activity unconfirmed/);
  assert.match(data.budget,/0\/7/);
  assert.match(JSON.stringify(data),/T1/);
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE|T[23]\b/);
  assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(state));
  assert.equal(require.cache[require.resolve('../tasks')],undefined);
  state.tasks.T1.dismissed=true;
  fs.writeFileSync(file,JSON.stringify(state));
  assert.doesNotMatch(JSON.stringify(await read()),/T1\b/);
  fs.appendFileSync(config,'\nOWNER_DISCORD_ID='+ '5'.repeat(18));
  await assert.rejects(read(),/Scope changed/);
});

test('loopback dashboard rejects foreign origins, invalid sessions, host changes and commands',async t=>{
  const {read}=fixture(t);
  const {origin,key,close}=await start({read});
  t.after(close);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const page=await fetch(origin);
  assert.equal(page.headers.get('cache-control'),'no-store');
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const html=await page.text();
  assert.ok(!html.includes(key));
  assert.doesNotMatch(html,/PRIVATE|T1\b/);
  new Function(html.split('<script>')[1].split('</script>')[0]);
  const headers={Authorization:'Bearer '+key};
  assert.equal((await fetch(origin+'/snapshot')).status,401);
  assert.equal((await fetch(origin+'/snapshot',{headers:{Authorization:'Bearer '+'q'.repeat(24)}})).status,401);
  assert.equal((await fetch(origin+'/snapshot',{headers:{...headers,Origin:'https://foreign.invalid'}})).status,403);
  const badHost=await new Promise((resolve,reject)=>http.get(origin+'/snapshot',{headers:{...headers,Host:'foreign.invalid'}},
    res=>{res.resume();resolve(res.statusCode);}).on('error',reject));
  assert.equal(badHost,403);
  assert.equal((await fetch(origin+'/approve',{method:'POST',headers})).status,404);
  assert.equal((await fetch(origin+'/snapshot?key=x',{headers})).status,404);
  const response=await fetch(origin+'/snapshot',{headers});
  assert.equal(response.status,200);
  assert.equal((await response.json()).projects.length,9);
  close();
  await assert.rejects(fetch(origin+'/snapshot',{headers}));
});

test('voice accepts one bounded local clip, enforces exclusions and cancels on shutdown',async t=>{
  const {read}=fixture(t);
  const gate=Promise.withResolvers(),entered=Promise.withResolvers(),last=Promise.withResolvers();
  let calls=0;
  const {origin,key,close}=await start({read,transcribe:async(buf,{short,signal})=>{
    assert.ok(short);
    assert.equal(buf.toString(),'clip');
    calls++;
    if(calls===1){entered.resolve();return gate.promise;}
    if(calls===2)return 'X three schedule';
    last.resolve(signal);
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true}));
  }});
  t.after(close);
  const send=(type='audio/webm',body='clip',source=origin)=>fetch(origin+'/voice',{method:'POST',body,
    headers:{Authorization:'Bearer '+key,Origin:source,'Content-Type':type}});
  assert.equal((await send('text/plain')).status,415);
  assert.equal((await send('audio/mp4','clip','https://foreign.invalid')).status,403);
  assert.equal((await send('audio/ogg','')).status,413);
  assert.equal(calls,0);
  const first=send();
  await entered.promise;
  assert.equal((await send()).status,429);
  gate.resolve('What changed for Hub?');
  assert.deepEqual(await (await first).json(),{text:'What changed for Hub?'});
  assert.equal((await send()).status,422);
  const pending=send().catch(()=>null);
  const signal=await last.promise;
  close();
  assert.ok(signal.aborted);
  await pending;
});

test('a console session expires even when the page remains open',async t=>{
  const {origin,close}=await start({read:async()=>({}),ttl:25});
  t.after(close);
  await new Promise(resolve=>setTimeout(resolve,100));
  await assert.rejects(fetch(origin));
});
