'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {create,snapshot,render,offline}=require('../pocket');
const pilot=require('../autopilot');
const now=Date.now();
const projects={x3:'x3-discord-admin-ai',hub:'server-hub',bridges:'bridges-app'};
function fixture(){
  const state={tasks:{}};
  const autopilot=pilot.create({state,projects,now:()=>now,save:()=>{}});
  function add(id,extra){
    state.tasks[id]={id,channel:'hq',profile:'owner',repo:projects.x3,kind:'plan',status:'done',
      finished:new Date(now-30000).toISOString(),workflow:{checks:['x3']},request:'PRIVATE',
      summary:'</script><script>PRIVATE',checkResults:[{key:'x3',status:'passed',passed:9}],...extra};
  }
  add('T1',{merged:new Date(now).toISOString()});
  add('T2',{checkResults:[{key:'x3',status:'failed',reason:'PRIVATE'}]});
  add('T3',{profile:'bridges-founders',repo:projects.bridges});
  add('T4',{channel:'elsewhere'});
  add('T5',{dismissed:true});
  add('T6',{kind:'look'});
  add('T7',{status:'superseded'});
  add('T8',{cancelRequested:true});
  add('T9',{repo:projects.hub,review:{result:'clear',head:'different',note:'PRIVATE'},checkedHead:'a'.repeat(40)});
  const tasks={allTasks:()=>Object.values(state.tasks),autopilot,
    projectAliases:Object.fromEntries(Object.entries(projects).map(([key,repo])=>[repo,key]))};
  return {tasks,state,add};
}

test('HQ projection is read-only, evidence based and contains no task text or restricted rows',()=>{
  const {tasks,state}=fixture();
  const owner={user:'owner',channel:'hq',owner:true};
  tasks.autopilot.command('start autopilot for hub: PRIVATE',owner);
  tasks.autopilot.command('confirm autopilot',owner);
  state.autopilot.jobs.hub.paused='PRIVATE';
  const before=JSON.stringify(state);
  const data=snapshot(tasks,'hq','owner',now);
  const report=JSON.stringify(data);
  assert.equal(data.projects.length,9);
  assert.doesNotMatch(report,/PRIVATE|\bT[3-8]\b|bridges-app|different|elsewhere/);
  assert.match(report,/T2 · Check issue/);
  assert.match(report,/T9 · Review needed/);
  assert.match(report,/1\/2 verified/);
  assert.match(report,/Paused/);
  assert.doesNotMatch(JSON.stringify(snapshot(tasks,'hq','other',now)),/Paused/);
  for(const p of data.projects){
    const card=render(data,p.key);
    assert.equal(card.components[0].components[0].options.filter(o=>o.default)[0].value,p.key);
    assert.ok(JSON.stringify(card.embeds).length<6000);
  }
  const html=offline(data,'hub').toString();
  assert.match(html,/const names=\["Hub","Overview"/);
  assert.doesNotMatch(html,/Booking overlap|PRIVATE|sample data|invented examples|<script src/);
  assert.match(html,/connect-src 'none'/);
  assert.equal(JSON.stringify(state),before);
});

test('paused goals with only a past merge still surface in the briefing and script-free copy',()=>{
  const {tasks,state}=fixture();
  state.tasks={T1:state.tasks.T1};
  const owner={user:'owner',channel:'hq',owner:true};
  tasks.autopilot.command('start autopilot for x3: PRIVATE',owner);
  tasks.autopilot.command('confirm autopilot',owner);
  state.autopilot.jobs.x3.paused='PRIVATE';
  const data=snapshot(tasks,'hq','owner',now);
  assert.match(data.projects[0].view[2],/X3 · Paused/);
  assert.equal(data.projects[0].view[3][1],'Paused');
  const html=offline(data,'all').toString();
  assert.match(html,/<noscript>.*X3 · Paused.*<\/noscript>/);
  assert.doesNotMatch(html,/PRIVATE/);
});

test('dashboard controls recheck owners, channel, bot, private message and action on each click',async()=>{
  const {tasks,state}=fixture(),owners=['owner'],ui=create(tasks,'hq',owners);
  assert.deepEqual(ui.launcher('dm'),{});
  assert.equal(ui.launcher('hq').components[0].components[0].custom_id,'pocket:v1:open');
  let replies=[],updates=[];
  const click=(action,overrides={})=>ui.interact({customId:'pocket:v1:'+action,channelId:'hq',user:{id:'owner'},
    isButton:()=>true,client:{user:{id:'bot'}},message:{author:{id:'bot'},flags:{has:n=>n===64}},
    reply:async m=>replies.push(m),update:async m=>updates.push(m),...overrides});
  for(const overrides of [{user:{id:'stranger'}},{user:{id:'owner',bot:true}},{channelId:'other'},
    {message:{author:{id:'impostor'}}},{message:{author:{id:'bot'}}}])await click('save:x3',overrides);
  for(const action of ['save:constructor','select','refresh:hub:extra','save:../x','approve:T2'])await click(action);
  assert.ok(replies.every(m=>m.flags===64 && !m.files && !m.embeds));
  assert.equal(updates.length,0);
  await click('open');
  assert.equal(replies.at(-1).flags,64);
  assert.equal(replies.at(-1).embeds.length,1);
  await click('select',{isButton:()=>false,isStringSelectMenu:()=>true,values:['x3']});
  assert.match(updates.at(-1).embeds[0].title,/T2/);
  state.tasks.T2.dismissed=true;
  await click('refresh:x3');
  assert.doesNotMatch(JSON.stringify(updates.at(-1)),/\bT2\b/);
  await click('save:x3');
  assert.equal(replies.at(-1).flags,64);
  assert.ok(Buffer.isBuffer(replies.at(-1).files[0].attachment));
  owners.length=0;
  await click('open');
  assert.equal(replies.at(-1).embeds,undefined);
  assert.equal(await ui.interact({customId:'pt'}),false);
});

test('project shortcuts open the requested view without accepting extra instructions',async()=>{
  const {dashboardRequest}=require('../pocket');
  assert.equal(dashboardRequest('Jarvis, show my X3 dashboard.'),'x3');
  assert.equal(dashboardRequest('Pull up the mobile dashboard for Bridges test'),'bridges-test');
  assert.equal(dashboardRequest('Show me the dashboard for Hub'),'hub');
  for(const text of ['X3 dashboard and approve T1','dashboard for unknown','constructor dashboard','dashboard for my team'])
    assert.equal(dashboardRequest(text),null);
  const {tasks}=fixture(),ui=create(tasks,'hq',['owner']),replies=[];
  const launch=ui.launcher('hq','x3').components[0].components[0].custom_id;
  const open=id=>ui.interact({customId:launch,channelId:'hq',user:{id},isButton:()=>true,
    client:{user:{id:'bot'}},message:{author:{id:'bot'}},reply:async m=>replies.push(m)});
  await open('other');
  await open('owner');
  assert.equal(replies[0].embeds,undefined);
  assert.equal(replies[1].flags,64);
  assert.match(replies[1].embeds[0].title,/^X3/);
});

test('history shows only recent HQ milestones, keeps the selected export first and caps the overview',async()=>{
  const {tasks,add,state}=fixture();
  const at=ms=>new Date(now-ms).toISOString();
  add('T10',{created:at(7000),approved:at(6000),finished:at(5000),pushed:at(4000),merged:at(3000)});
  add('T11',{finished:at(-1000),created:at(7*86400000),approved:'PRIVATE'});
  const recent=snapshot(tasks,'hq','owner',now,true);
  const x3=recent.projects.find(p=>p.key==='x3');
  assert.deepEqual(x3.events.filter(e=>e[2]==='T10').map(e=>e[3]),
    ['Merge recorded','Branch pushed','Work finished · checks verified','Work authorized','Task created']);
  assert.doesNotMatch(JSON.stringify(recent.projects.map(p=>p.events)),/PRIVATE|\bT[3-8]\b|\bT11\b/);
  assert.equal(snapshot(tasks,'hq','owner',now).projects[0].events.length,0);
  const html=offline(recent,'x3').toString();
  assert.ok(html.includes('const timelines=['+JSON.stringify(x3.events)));
  assert.doesNotMatch(html,/sampleTime|PRIVATE/);
  for(let n=12;n<35;n++)add('T'+n,{finished:at(100*n)});
  assert.equal(snapshot(tasks,'hq','owner',now,true).projects[0].events.length,12);
  const ui=create(tasks,'hq',['owner']),replies=[];
  const click=key=>ui.interact({customId:'pocket:v1:history:'+key,channelId:'hq',user:{id:'owner'},
    isButton:()=>true,client:{user:{id:'bot'}},message:{author:{id:'bot'},flags:{has:n=>n===64}},
    reply:async m=>replies.push(m)});
  await click('x3');
  assert.equal(replies[0].flags,64);
  assert.match(replies[0].embeds[0].description,/X3 T12/);
  assert.doesNotMatch(replies[0].embeds[0].description,/PRIVATE|Hub|T9\b/);
  state.tasks={};
  await click('hub');
  assert.match(replies[1].embeds[0].description,/No dated/);
});

test('private review distinguishes missing checks, patch-only work and stale clicks',async()=>{
  const {tasks,state,add}=fixture();
  state.tasks={};
  add('T61',{workflow:{checks:['unit','browser','PRIVATE']},checkResults:[{key:'unit',status:'passed'}],pushed:new Date().toISOString()});
  add('T62',{workflow:{checks:['patch']},checkResults:[{key:'patch',status:'passed'}]});
  const ui=create(tasks,'hq',['owner']),replies=[];
  const review=key=>ui.interact({customId:'pocket:v1:review:'+key,user:{id:'owner'},channelId:'hq',
    client:{user:{id:'bot'}},message:{author:{id:'bot'},flags:{has:n=>n===64}},isButton:()=>true,
    reply:async m=>replies.push(m)});
  await review('all');
  assert.equal(replies[0].flags,64);
  assert.equal(replies[0].embeds[0].fields.length,1);
  assert.match(replies[0].embeds[0].fields[0].value,/WebKit.*unknown check[\s\S]*details T61/);
  await review('x3');
  assert.match(replies[1].embeds[0].fields[1].value,/Behavior unverified/);
  assert.doesNotMatch(JSON.stringify(replies),/PRIVATE/);
  state.tasks.T61.dismissed=true;
  state.tasks.T62.merged=new Date().toISOString();
  await review('x3');
  assert.equal(replies[2].embeds[0].fields.length,0);
  assert.doesNotMatch(JSON.stringify(replies[2]),/T61|T62/);
});

test('live view updates only on change, expires and stops after access loss or a failed edit',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {tasks,state}=fixture(),owners=['owner'],ui=create(tasks,'hq',owners);
  const edits=[],replies=[];
  let fail=false;
  const click=(action,id='panel')=>ui.interact({customId:'pocket:v1:'+action,channelId:'hq',user:{id:'owner'},
    isButton:()=>true,client:{user:{id:'bot'}},message:{id,author:{id:'bot'},flags:{has:n=>n===64}},
    reply:async m=>replies.push(m),update:async m=>edits.push(m),editReply:async m=>{
      edits.push(m);
      if(fail)throw Error('Gone');
    }});
  const tick=async ms=>{t.mock.timers.tick(ms);await Promise.resolve();};
  await click('watch:x3');
  assert.match(edits[0].embeds[0].description,/Watching/);
  await click('watch:hub','other');
  assert.equal(replies[0].flags,64);
  await tick(15000);
  assert.equal(edits.length,1);
  state.tasks.T2.dismissed=true;
  await tick(15000);
  assert.equal(edits.length,2);
  assert.doesNotMatch(edits[1].embeds[0].title,/T2/);
  await tick(270000);
  assert.equal(edits.length,3);
  assert.doesNotMatch(edits[2].embeds[0].description,/Watching/);
  await click('watch:hub');
  await click('stop:hub');
  state.tasks.T9.dismissed=true;
  await tick(15000);
  assert.equal(edits.length,5);
  await click('watch:x3');
  owners.length=0;
  state.tasks.T2.dismissed=false;
  await tick(15000);
  assert.equal(edits.length,6);
  owners.push('owner');
  await click('watch:x3');
  fail=true;
  state.tasks.T2.dismissed=true;
  await tick(15000);
  await tick(300000);
  assert.equal(edits.length,8);
});

test('a delayed live edit cannot overwrite a newly selected project',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now});
  const {tasks,state}=fixture(),ui=create(tasks,'hq',['owner']);
  const gate=Promise.withResolvers(),events=[];
  const base={channelId:'hq',user:{id:'owner'},client:{user:{id:'bot'}},
    message:{id:'panel',author:{id:'bot'},flags:{has:n=>n===64}}};
  await ui.interact({...base,customId:'pocket:v1:watch:x3',isButton:()=>true,
    update:async()=>{},editReply:async()=>{events.push('editing');await gate.promise;events.push('done');}});
  state.tasks.T2.dismissed=true;
  t.mock.timers.tick(15000);
  const changing=ui.interact({...base,customId:'pocket:v1:select',isStringSelectMenu:()=>true,values:['hub'],
    deferUpdate:async()=>events.push('deferred'),editReply:async m=>events.push(m.embeds[0].title)});
  assert.deepEqual(events,['editing','deferred']);
  gate.resolve();
  await changing;
  t.mock.timers.tick(300000);
  assert.deepEqual(events,['editing','deferred','done','Hub · T9 · Review needed']);
});

test('pending plans stay visible behind blockers and do not claim to be running',()=>{
  const {tasks,state,add}=fixture();
  state.tasks={};
  tasks.autopilot.waitingForIdle=t=>t.id==='T10';
  add('T10',{status:'planned',finished:new Date(now-16*86400000).toISOString()});
  const overview=snapshot(tasks,'hq','owner',now).projects[0].view;
  assert.match(overview[2],/T10.*Waiting for idle/);
  for(let n=11;n<=16;n++)add('T'+n,{status:'failed'});
  const page=render(snapshot(tasks,'hq','owner',now),'x3');
  assert.match(JSON.stringify(page),/T10 · Plan saved/);
});

test('spoken briefings defer privately, reject overlap, and fall back to safe text',async()=>{
  const {tasks}=fixture(),gate=Promise.withResolvers(),calls=[],replies=[];
  const ui=create(tasks,'hq',['owner'],async text=>{
    calls.push(text);
    if(calls.length>1)throw Error('PRIVATE');
    return gate.promise;
  });
  const hear=()=>ui.interact({customId:'pocket:v1:audio:x3',user:{id:'owner'},channelId:'hq',
    client:{user:{id:'bot'}},message:{author:{id:'bot'},flags:{has:n=>n===64}},isButton:()=>true,
    deferReply:async m=>assert.equal(m.flags,64),editReply:async m=>replies.push(m),reply:async m=>replies.push(m)});
  const first=hear();
  await hear();
  assert.equal(calls.length,1);
  assert.match(replies[0].content,/being prepared/);
  gate.resolve(Buffer.alloc(512));
  await first;
  assert.equal(replies[1].files[0].name,'jarvis-briefing.mp3');
  await hear();
  assert.match(replies[2].content,/voice unavailable.*X3.*T2/);
  assert.doesNotMatch(JSON.stringify({replies,calls}),/PRIVATE/);
});

test('speech files use a private temporary directory and are cleared on success and failure',async()=>{
  const {synthesize}=require('../briefing-audio');
  const fs=require('node:fs'),path=require('node:path');
  for(const fail of [true,false]){
    let dir;
    const run=async(bin,args)=>{
      if(bin==='/usr/bin/say'){
        dir=path.dirname(args[1]);
        assert.equal(fs.readFileSync(args[3],'utf8'),'HQ summary');
        assert.equal(args.includes('HQ summary'),false);
        fs.writeFileSync(args[1],'sample');
        if(fail)throw Error('unavailable');
      }else{
        assert.equal(bin,'/opt/homebrew/bin/ffmpeg');
        assert.equal(args.at(-1),'pipe:1');
        return {stdout:Buffer.alloc(400)};
      }
    };
    if(fail)await assert.rejects(synthesize('HQ summary',run),/unavailable/);
    else assert.equal((await synthesize('HQ summary',run)).length,400);
    assert.equal(fs.existsSync(dir),false);
  }
  await assert.rejects(synthesize('[[rate 999]]',assert.fail),/Invalid/);
});

test('the private dashboard keeps closed recovery guidance after a task ages out',()=>{
  const {tasks,state}=fixture();
  const owner={user:'owner',channel:'hq',owner:true};
  tasks.autopilot.command('start autopilot for hub: PRIVATE',owner);
  tasks.autopilot.command('confirm autopilot',owner);
  const j=state.autopilot.jobs.hub;
  Object.assign(j,{task:'T9',until:now-100});
  Object.assign(state.tasks.T9,{autopilot:j.key,finished:new Date(now-30*86400000).toISOString()});
  const hub=snapshot(tasks,'hq','owner',now).projects.find(p=>p.key==='hub');
  assert.match(hub.view[2],/outstanding review/);
  assert.doesNotMatch(JSON.stringify(hub),/PRIVATE/);
});
