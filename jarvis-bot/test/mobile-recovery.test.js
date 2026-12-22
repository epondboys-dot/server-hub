'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
function block(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i);
  return html.slice(i,j);
}
test('Machines opens from overview and Hub, displays one read-only card per host and flags missing timestamps',()=>{
  const rows=['Jarvis','PA PC','FL PC','tradingserver'].map((name,i)=>({
    name,state:i===3?'attention':'unknown',minutes:i===3?2:null,notes:['fixture']
  }));
  const ctx={data:{maintenance:rows},go:f=>{ctx.target=f.kind;},
    element:(tag,text,cls)=>({tag,text,cls,style:{setProperty(){}},append(...args){this.parts=args;}})};
  vm.runInNewContext(block('function machineLink()', 'function renderPanel()'),ctx);
  const button=ctx.machineLink();
  assert.equal(button.tag,'button');
  button.onclick();
  assert.equal(ctx.target,'machines');
  const cards=ctx.machinePanel(rows);
  assert.equal(cards.filter(c=>c.tag==='article').length,4);
  assert.match(cards[0].parts[2].text,/No update timestamp/);
  assert.match(cards[3].parts[2].text,/Scan 2m ago/);
  assert.equal(cards[3].parts[0].parts[1].text,'Attention');
  assert.match(cards[4].text,/Approvals stay in HQ/);
  assert.match(html,/p.key==='hub'&&data.maintenance/);
  assert.match(html,/data.maintenance\?\.length\?\[machineLink\(\)\]/);
});
test('Brain Home opens the paired dashboards and keeps Machines reachable before the first scan',()=>{
  const nodes={},target=[],ctx={focus:{kind:'all'},data:{projects:[{key:'all',name:'Overview'}]},
    layout:'tall',converse:false,go:f=>target.push(f.key||f.kind),fullBrain:()=>target.push('home'),
    $:id=>nodes[id]||={setAttribute(key,value){this[key]=value;}}};
  vm.runInNewContext(block('function dashboardTarget(', 'function closeCatalog('),ctx);
  ctx.renderDashboards();
  assert.equal(nodes['#dashboards'].hidden,false);
  assert.equal(nodes['#homeTrading'].hidden,true);
  assert.equal(nodes['#machineAlerts'].hidden,true);
  nodes['#homeTrading'].onclick();
  nodes['#homeMachines'].onclick();
  ctx.data.projects.push({key:'trading',name:'Trading'});
  ctx.data.maintenance=[{state:'attention'},{state:'unknown'},{state:'attention'}];
  ctx.renderDashboards();
  assert.equal(nodes['#homeTrading'].hidden,false);
  assert.equal(nodes['#machineAlerts'].textContent,'2');
  assert.match(nodes['#homeMachines']['aria-label'],/2 needing attention/);
  for(const id of ['Trading','Agents','Library'])nodes['#home'+id].onclick();
  ctx.focus.kind='machines';
  ctx.renderDashboards();
  assert.equal(nodes['#dashboards'].hidden,true);
  ctx.openDashboard(ctx.dashboardTarget('Go home',ctx.data.projects));
  ctx.data=null;
  nodes['#homeMachines'].onclick();
  assert.deepEqual(target,['machines','trading','agents','library','home']);
});
test('navigation matches only exact dashboard requests and available projects',()=>{
  const ctx={};
  vm.runInNewContext(block('function dashboardTarget(', 'function openDashboard('),ctx);
  const projects=[{key:'trading',name:'Trading'},{key:'x3',name:'X3'},{key:'bridges-test',name:'Bridges Test'}];
  for(const [q,destination] of [['Open the machines dashboard.','machines'],['Show me the trading desk','trading'],
    ['go to X3','x3'],['Open Bridges Test','bridges-test'],['Open Brain Home','all'],['show agents','agents']]){
    const f=ctx.dashboardTarget(q,projects);
    assert.equal(f.key||f.kind,destination);
  }
  for(const q of ['open bridges','open machines and restart PA','pause desk','show trading losses','go to https://example.org','confirm update desk'])
    assert.equal(ctx.dashboardTarget(q,projects),undefined,q);
});
test('dashboard shortcuts stay out of chat and speech, with private projects text only',async()=>{
  const nodes={},opened=[],ctx={data:{projects:[{name:'X3',key:'x3'},{name:'Bridges',key:'bridges'}]},
    $:id=>nodes[id]||={classList:{remove(){}}},unlockAudio(){},notice(){},openDashboard:f=>opened.push(f.key||f.kind)};
  vm.runInNewContext(block('function dashboardTarget(', 'function openDashboard(')+block('async function askJarvis(', "$('#question').onfocus"),ctx);
  await ctx.askJarvis('open machines',true);
  await ctx.askJarvis('open X3',true);
  await ctx.askJarvis('open Bridges',true);
  await ctx.askJarvis('open X3');
  await ctx.askJarvis('open Bridges');
  assert.deepEqual(opened,['machines','x3','bridges']);
});
test('a missed poll keeps the view only within the active session and never replays messages',async()=>{
  const calls=[],nodes={},before={now:1};
  const ctx={token:'fixture',loading:false,remote:true,generation:1,deadline:Date.now()+60000,
    data:before,device:'',pairUntil:0,pairTimer:null,clearTimeout,AbortSignal,headers:()=>({}),
    $:id=>nodes[id]||=( {hidden:true} ),focus:{kind:'chat'},stamp(){},noteChanges(){},
    lock(){ctx.token='';ctx.data=null;},fetch:async url=>{calls.push(url);throw Error('offline');}};
  vm.runInNewContext(block('async function refresh(', "$('#login').onsubmit"),ctx);
  await ctx.refresh();
  assert.equal(ctx.data,before);
  assert.equal(nodes['#network'].hidden,false);
  ctx.fetch=async url=>{calls.push(url);return {ok:true,status:200,json:async()=>({now:2,remainingMs:10000})};};
  await ctx.refresh();
  assert.equal(ctx.data.now,2);
  assert.equal(nodes['#network'].hidden,true);
  assert.deepEqual(calls,['/snapshot','/snapshot']);
  ctx.fetch=async()=>({ok:false,status:503});
  await ctx.refresh();
  assert.equal(ctx.data.now,2);
  ctx.deadline=1;
  await ctx.refresh();
  assert.equal(ctx.data,null);
  ctx.data=before;ctx.token='fixture';ctx.deadline=Date.now()+10000;
  ctx.fetch=async()=>({ok:false,status:401});
  await ctx.refresh();
  assert.equal(ctx.data,null);
});
test('an old resume cannot reopen a locked tab or overwrite a new session',async()=>{
  const ctx={remote:true,device:'fixture',token:'',generation:1,AbortSignal,
    fetch:async()=>({ok:true,json:async()=>{ctx.generation++;return {key:'late'};}})};
  vm.runInNewContext(block('async function resume()', 'async function rememberDevice'),ctx);
  assert.equal(await ctx.resume(),false);
  assert.equal(ctx.token,'');
});
test('work expands the phone sheet before scrolling and folding resets the scroll',()=>{
  const nodes={},state=new Set(['min']);
  const ctx={layout:'tall',data:{},converse:false,go(){},measureSoon(){},
    requestAnimationFrame:fn=>fn(),$:id=>nodes[id]||={setAttribute(){},classList:{
      remove:k=>state.delete(k),toggle:(k,v)=>v?state.add(k):state.delete(k)}}};
  vm.runInNewContext(block('function foldSheet(', "$('#grip').onclick")+block("$('#work').onclick=", '// Brain tools'),ctx);
  let scrolled=false;
  nodes['#part-autopilot']={isConnected:true,scrollIntoView(){assert.ok(!state.has('min'));scrolled=true;}};
  nodes['#work'].onclick();
  assert.ok(scrolled);
  nodes['#sheet'].scrollTop=500;
  ctx.foldSheet(true);
  assert.equal(nodes['#sheet'].scrollTop,0);
  assert.ok(html.includes('body.bare:not([data-layout=tall]) #sheet'));
});

test('a phone app switch keeps one pending answer silent, preserves the next draft and respects lock',async()=>{
  for(const locked of [false,true]){
    const nodes={},noop=()=>{};
    let complete,calls=0,spoken=0;
    const ctx={pendingAsk:null,voiceVersion:0,generation:1,chat:[],thinking:0,selected:'all',focus:{kind:'chat'},
      recorder:null,voiceRequest:null,openingMic:false,data:{projects:[]},layout:'tall',
      $:id=>nodes[id]||=( {hidden:true,value:'',blur:noop,classList:{add:noop,remove:noop}} ),
      document:{hidden:false},questionView:()=>null,headers:noop,go:noop,notice:noop,caption:noop,
      ackFor:()=> 'Working',md:(el,text)=>{el.textContent=text;},mentioned:()=>[],renderPanel:noop,
      unlockAudio:noop,AbortSignal,say:()=>spoken++,fetch:()=>{calls++;return new Promise(r=>{complete=r;});}};
    vm.runInNewContext(block('function dashboardTarget(', 'function openDashboard(')+block('async function askJarvis(', "$('#question').onfocus"),ctx);
    const input=ctx.$('#question');
    const pending=ctx.askJarvis('first');
    input.value='next';
    ctx.$('#ask').onsubmit({preventDefault:noop});
    assert.equal(calls,1);
    assert.equal(input.value,'next');
    ctx.voiceVersion++; // stopVoice runs when the page is hidden, then the owner returns
    if(locked){ctx.generation++;ctx.chat.length=0;ctx.pendingAsk=null;}
    complete({ok:true,json:async()=>({text:'answer'})});
    await pending;
    assert.equal(spoken,0);
    assert.equal(ctx.pendingAsk,null);
    assert.deepEqual(ctx.chat.map(row=>row.text),locked?[]:['first','answer']);
  }
});

test('touch jitter keeps the camera fixed, real drags move it, and a pinch never becomes a tap',()=>{
  const handlers={},goal={yaw:0,pitch:0,dist:3};
  let taps=0;
  const ctx={canvas:{addEventListener:(k,fn)=>handlers[k]=fn,setPointerCapture(){}},goal,
    focus:{kind:'all'},fitDist:()=>3,tapAt(){taps++;},performance:{now:()=>100},lastInput:0};
  vm.runInNewContext(block('let lastManipulation=', 'function nearestRegion('),ctx);
  const fire=(kind,id,x)=>handlers['pointer'+kind]({pointerId:id,clientX:x,clientY:1});
  fire('down',1,100);fire('move',1,105);fire('up',1,105);
  assert.equal(goal.yaw,0);
  assert.equal(taps,1);
  fire('down',1,100);fire('move',1,105);fire('move',1,120);fire('up',1,120);
  assert.equal(goal.yaw,-.13);
  fire('down',1,100);fire('down',2,120);fire('move',2,100);
  assert.equal(goal.dist,3);
  fire('move',2,120);fire('move',2,130);
  assert.equal(goal.dist,2);
  fire('up',2,130);fire('up',1,100);
  assert.equal(taps,1);
});
test('idle phone frames yield, while touch, layout changes and desktop draw immediately',()=>{
  const focus={},ctx={frame:1,document:{hidden:false},lite:true,pointers:new Map(),childDirty:false,
    labelsFor:focus,focus,lastInput:-1000,lastFrame:0,schedule(){},draws:0};
  vm.runInNewContext(block('function draw(now){','  updateCamera(dt);')+' draws++;}',ctx);
  for(const now of [16,33,50,66])ctx.draw(now);
  assert.equal(ctx.draws,2);
  ctx.pointers.set(1,[]);ctx.draw(70);ctx.pointers.clear();
  ctx.childDirty=true;ctx.draw(75);ctx.childDirty=false;
  ctx.lite=false;ctx.draw(80);
  ctx.document.hidden=true;ctx.draw(120);
  assert.equal(ctx.draws,5);
});
