'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {reader,start}=require('../local-console');

test('X3 highlights guides once, sorts reports and keeps every other project generic',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const groups=new Function(html.slice(html.indexOf('const ART_GROUPS='),html.indexOf('function artifactParts('))+';return projectGroups')();
  const files=['Tutorial_intro.mp4','Report.pdf','Report2.pdf','Weekly_report.pdf','clip.mp4','other'].map((name,i)=>({item:{name,group:i===5?'Unknown':i===4||!i?'Videos':'Documents',at:i}}));
  const x=groups([{key:'x3'}],files);
  assert.deepEqual(x.get('Tutorials & guides'),[files[0]]);
  assert.deepEqual(x.get('Reports'),[files[3],files[1]]);
  assert.deepEqual(x.get('Videos'),[files[4]]);
  for(const key of ['trading','bridges','bridges-test','retro','hub','crease','sixes','x3']){
    const g=groups([{key}],files);
    assert.equal(g.has('Reports'),key==='x3');
    assert.deepEqual([...g.values()].flat().map(f=>files.indexOf(f)).sort(),[0,1,2,3,4,5]);
  }
  assert.ok(html.includes("if(p.key==='trading')out.push(desk"));
});

test('desk approvals replace one another and expire, cancel or execute only once',async()=>{
  const d=require('../desk');
  const use=(at=10)=>d.consume('update','owner','hq',at);
  d.preview('update','owner','hq',10);
  assert.equal(d.consume('update','other','hq',11),false);
  assert.equal(d.consume('update','owner','elsewhere',11),false);
  assert.equal(use(),true);
  assert.equal(use(),false);
  for(const at of [9,300010]){
    d.preview('update','owner','hq',10);
    assert.equal(use(at),false);
  }
  d.preview('update','owner','hq',10);
  d.preview('restart','owner','hq',10);
  assert.equal(use(),false);
  assert.ok(d.isDeskCommand('cancel desk'));
  await d.handle('cancel desk','owner',{},()=>{},'hq');
  assert.equal(d.consume('restart','owner','hq',11),false);
});

test('builder dashboard separates edits from proposals, retries and reminder use',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const lines=new Function(html.slice(html.indexOf('function practiceLines('),html.indexOf('function openAgent('))+';return practiceLines')();
  assert.deepEqual(lines({job:'build'}),[]);
  const a={job:'build',score:{runs:9,passed:7},edits:{runs:5,passed:2,numeric:1,recovered:1,retries:2},
    practice:{misses:2,assisted:1,assistedPassed:1}};
  assert.match(lines(a).join(' '),/3\/5 edits passed first try .*1\/2 retries recovered.*2 distinct revisions.*With reminder 1\/1 .*without 2\/4/);
  assert.deepEqual(lines({...a,job:'review'}),[]);
  a.practice.strict=1;
  a.practice.models=[{tag:'local:a',runs:5,passed:4}];
  assert.match(lines(a).join(' '),/4\/5 edits passed first try .*1 strict equivalents.*local:a .*4\/5 first try.*without 3\/4/);
});

test('only Trading opens the paired desk in a separate tab without forwarding credentials',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const element=(tag,text)=>({tag,text,append(child){this.child=child;}});
  const card=new Function('element',html.slice(html.indexOf('function deskCard('),html.indexOf('function fullBrain('))+';return deskCard')(element);
  const url=require('../desk').PHONE_URL;
  for(const bad of [null,url+'/reset',url+'?key=x',url+'.example.com','javascript:alert(1)'])assert.equal(card('trading',bad),null);
  for(const key of ['all','bridges','x3'])assert.equal(card(key,url),null);
  const a=card('trading',url).child;
  assert.equal(a.href,url);
  assert.equal(a.target,'_blank');
  assert.equal(a.rel,'noopener noreferrer');
  assert.match(a.child.text,/Tailscale/);
  assert.match(html,/deskCard\(p.key,data.deskUrl\)/);
});

function views(){
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const code=html.slice(html.indexOf('function questionView('),html.indexOf('const regions='));
  return new Function(code+';return {questionView,answerView}')();
}

test('dashboard questions keep follow-ups scoped and distinguish the Bridges test copy',async t=>{
  const {read}=fixture(t),data=await read();
  const {questionView}=views();
  for(const p of data.projects.slice(1)){
    assert.deepEqual(questionView('How is '+p.name+' doing?',data.projects,'all'),[p.key,'status']);
    assert.deepEqual(questionView('What changed for '+p.name+'?',data.projects,'hub'),[p.key,'changes']);
    assert.deepEqual(questionView(p.name+' checks',data.projects,'all'),[p.key,'checks']);
    assert.deepEqual(questionView('What failed?',data.projects,p.key),[p.key,'failed']);
  }
  for(const [q,key,mode] of [['checks for bridges test copy','bridges-test','checks'],
    ['What happened to T42?','retro','T42'],['How’s the trading desk doing?','trading','status'],
    ['Please show me T 1 for Hub','hub','T1'],['What passed?','retro','passed'],
    ['what needs my attention','retro','review'],['overview','all','status']])
    assert.deepEqual(questionView(q,data.projects,'retro'),[key,mode],q);
  for(const q of ['approve T1','merge T1','checks for X3 and Hub','run checks','restart','T1 then T2'])
    assert.equal(questionView(q,data.projects,'retro'),undefined);
});

test('overview answers use scoped check evidence and task IDs even after a merge',async t=>{
  const {read,state,file}=fixture(t);
  const {answerView}=views();
  const base={...state.tasks.T1,status:'done',finished:new Date().toISOString(),workflow:{checks:['hub']},
    checkResults:[{key:'hub',status:'passed',passed:5}],checkedHead:'a'.repeat(40)};
  state.tasks.T1=base;
  state.tasks.T4={...base,id:'T4',merged:base.finished,mergedHead:'b'.repeat(40)};
  state.tasks.T5={...base,id:'T5',repo:'retro-game-platform',checkResults:[]};
  fs.writeFileSync(file,JSON.stringify(state));
  const data=await read();
  const ask=(key,q)=>answerView(data,key,q)[1];
  assert.match(ask('all','passed'),/Hub · T1/);
  assert.doesNotMatch(ask('all','passed'),/T4|T5/);
  assert.match(ask('all','failed'),/T4/);
  assert.match(ask('all','failed'),/T5/);
  assert.match(ask('hub','T4'),/Merged revision unverified/);
  assert.match(ask('retro','T4'),/No visible/);
  assert.match(ask('all','T2'),/No visible/);
  assert.doesNotMatch(ask('all','checks'),/PRIVATE|T2|T3/);
});

test('voice drops a completed transcript after owner configuration changes',async t=>{
  const {read,config}=fixture(t);
  const {origin,key,close}=await start({read,transcribe:async()=>{
    fs.writeFileSync(config,'OWNER_DISCORD_ID='+'3'.repeat(18)+'\nJARVIS_CHANNEL_ID='+'1'.repeat(18));
    return 'What happened for Hub?';
  }});
  t.after(close);
  const response=await fetch(origin+'/voice',{method:'POST',body:'clip',headers:{
    Authorization:'Bearer '+key,Origin:origin,'Content-Type':'audio/webm'}});
  assert.equal(response.status,422);
  assert.equal(await response.text(),'');
});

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
  const snapshot=await response.json();
  assert.equal(snapshot.projects.length,9);
  assert.equal(snapshot.deskUrl,require('../desk').PHONE_URL);
  assert.ok(!html.includes(snapshot.deskUrl));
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

test('index lookup stays in the authenticated catalog and snapshots identify stale pages',async t=>{
  const {origin,key,close}=await start({read:async()=>({projects:[{key:'hub'}],libraryCatalog:{docs:{hub:['README.md']}}})});
  t.after(close);
  const headers={Origin:origin,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const post=(body,h=headers)=>fetch(origin+'/library-search',{method:'POST',headers:h,body:JSON.stringify(body)});
  const body={query:'forecast',project:'hub'};
  assert.equal((await post(body,{...headers,Authorization:'Bearer invalid'})).status,401);
  assert.equal((await post(body,{...headers,Origin:'https://example.org'})).status,403);
  assert.equal((await post({...body,project:'bridges'})).status,400);
  assert.equal((await post({...body,project:'x3'})).status,403);
  assert.equal((await post({...body,path:'notes.txt'})).status,400);
  assert.equal((await post({...body,query:'a'})).status,400);
  assert.deepEqual(await (await post(body)).json(),{docs:{}});
  const {uiRevision}=await (await fetch(origin+'/snapshot',{headers})).json();
  assert.match(uiRevision,/^[a-f0-9]{16}$/);
  assert.ok((await (await fetch(origin)).text()).includes(uiRevision));
});

test('Brain desk only runs three approved reads and checks scope before releasing results',async t=>{
  const {read}=fixture(t);
  const calls=[];
  let active=true;
  const {origin,key,close}=await start({read:async()=>active?read():{projects:[]},deskRead:async view=>{
    calls.push(view);
    if(view==='report')active=false;
    if(view==='research')return {text:'**Paper only**',panel:{rules:[]}};
    return '**Paper only**';
  }});
  t.after(close);
  const post=(body,auth=key)=>fetch(origin+'/desk',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post({view:'status'},'invalid')).status,401);
  for(const view of ['restart','pause','resume','confirm','stop','status;start','orders'])assert.equal((await post({view})).status,400);
  assert.equal((await post({view:'report',command:'start'})).status,400);
  const response=await post({view:'research'});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{text:'Paper only',panel:{rules:[]}});
  assert.deepEqual(await (await post({view:'status'})).json(),{text:'Paper only'});
  assert.equal((await post({view:'report'})).status,403);
  assert.deepEqual(calls,['research','status','report']);
});
test('research view uses status only, excludes raw output and handles older versions',async()=>{
  const {brainRead}=require('../desk');
  const data={running:true,desk:{reader:'webull',readerStatus:'Pending paper read',research:{enabled:true,active:true,next:'SPY',halts:false}},other:'private'};
  const run=async(_,command)=>{assert.equal(command,'status');return {ok:true,out:JSON.stringify(data)};};
  const result=await brainRead({},'research',run);
  assert.match(result,/webull.*Pending paper read/);
  assert.match(result,/next SPY/);
  assert.doesNotMatch(result,/private/);
  data.desk.research.sessions=[{date:'2026-12-21',attempts:20,bothRecent:2,gaps:1,failed:2},{date:'private',attempts:1}];
  const observations=await brainRead({},'research',run);
  assert.match(observations,/2026-12-21 · 2\/20 · 2 failed/);
  assert.doesNotMatch(observations,/private/);
  data.desk.stockSource='webull';
  Object.assign(data.desk.research,{weekUntil:Date.parse('2026-12-29T02:00Z'),cryptoActive:true,
    lastCrypto:{at:Date.parse('2026-12-23T03:00Z')},report:{stocks:40,delayed:38,news:'private'},selfTest:{passed:true}});
  const week=await brainRead({},'research',run);
  assert.match(week,/Stock checks 40 .*delayed 38/);
  assert.match(week,/Stop drills passed/);
  assert.doesNotMatch(week,/private|Alpaca/);
  assert.match(await brainRead({},'status',run),/last attempt 2026-12-23 03:00 UTC/);
  data.desk.research.cryptoActive=false;
  assert.match(await brainRead({},'status',run),/week paused/);
  delete data.desk.research;
  assert.match(await brainRead({},'research',run),/update/);
  await assert.rejects(brainRead({},'restart',run));
  await assert.rejects(brainRead({},'status',async()=>({ok:false,err:'private'})),/unavailable/);
});

test('Trading panel buttons request the intended read and suppress replies after lock',async()=>{
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const element=(tag,text)=>({tag,text,style:{},children:[],setAttribute(){},append(child){this.children.push(child);}});
  const source=html.slice(html.indexOf("let deskResult="),html.indexOf("function deskCard("));
  const calls=[];
  const ui=new Function("element","fetch", "let generation=1,token='active';const headers=h=>h,renderPanel=()=>{};"+source+
    ";return {controls:deskControls,lock:()=>{generation++;token='';deskResult='';},result:()=>deskResult}")(element,async (url,options)=>{
    calls.push([url,JSON.parse(options.body).view]);return {ok:true,json:async()=>({text:'paper snapshot'})};
  });
  for(const b of ui.controls().children.slice(0,3))await b.onclick();
  assert.deepEqual(calls.map(x=>x.join(' ')),['/desk status','/desk report','/desk research']);
  assert.match(ui.result(),/paper snapshot/);
  const pending=ui.controls().children[0].onclick();ui.lock();await pending;
  assert.equal(ui.result(),'');
});
