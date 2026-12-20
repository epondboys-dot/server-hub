'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../local-console.html'),'utf8');
function block(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i);
  return html.slice(i,j);
}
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
    vm.runInNewContext(block('async function askJarvis(', "$('#question').onfocus"),ctx);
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
