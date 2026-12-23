'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const agent=require('../machine-maintenance'),scout=require('../software-updates');
const now=Date.parse('2026-12-21T22:00Z');
const app=(id,version='3.0.9',available='3.0.10')=>({id,name:id,version,available,source:'winget'});
const line=w=>'@@updates '+JSON.stringify(w);
const windows=()=>({rebootPending:false,wu:[],apps:[app('7zip.7zip','26.05.00.0','26.06'),app('VideoLAN.VLC'),app('Tailscale.Tailscale')],
  idleApps:['7zip.7zip','VideoLAN.VLC','Tailscale.Tailscale'],gpu:[]});
function health(){
  return {at:new Date(now).toISOString(),machines:[
    {name:'Jarvis',online:true,readings:[{key:'jarvis.backup',level:'ok'}]},
    {name:'PA PC',online:true,readings:require('../health')._test.pcReadings({
      rebootPending:false,desktopUser:'test',sshStartMode:'Auto',sshState:'Running'}, {},'pa')},
    {name:'tradingserver',online:true,readings:[{key:'ts.desk',level:'ok'},{key:'ts.paper',level:'ok'},{key:'ts.startup',level:'ok'}]}
  ]};
}
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'machine-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const state={dir,time:now,pa:windows(),health:health(),sent:[],calls:[],open:new Set()};
  const handle=agent.controller(()=>state.time);
  const deps={dir,now,workerOp:async op=>{assert.equal(op,'updates');return line(state.pa);},
    jarvis:async()=>({items:[],notes:[]}),flPc:()=>({at:now,updates:windows()}),
    remote:async(_,op)=>{assert.equal(op,'updates');return {ok:true,out:'OS Ubuntu\nREBOOT-REQUIRED yes\nAPT-COMPLETE 0'};}};
  const ctx={owner:true,user:'me',channel:'hq',home:'hq',guild:{},reply:async m=>state.sent.push(m),
    busy:()=>false,blocked:()=>false,exclusive:async(label,reply,fn)=>fn(),
    scan:async()=>({report:await scout.check({},deps),raw:line(state.pa)}),
    rescan:async()=>({row:await scout.freshPa({},deps),raw:line(state.pa)}),
    health:async()=>state.health,desk:async()=>'Desk fixture',
    verification:{begin(i){state.open.add(i.id);return ()=>state.open.delete(i.id);}},
    worker:async(op,ms,input)=>{
      const body=JSON.parse(input),item=body.maintenance||body;
      state.calls.push([op,item.id]);
      if(op==='installupdate'){
        assert.equal(body.id,undefined);
        assert.equal(body.until,now+300000);
        return '@@install installed';
      }
      assert.equal(op,'verifyupdate');
      return '@@verified {"result":"installed","restart":false}';
    }};
  state.ctx=ctx;
  state.deps=deps;
  state.send=(text,overrides)=>handle(text,{...ctx,...overrides});
  state.plan=async()=>{
    await state.send('maintenance');
    const m=state.sent.at(-1).match(/confirm maintenance [0-9a-f]{8} backup checked/);
    assert.ok(m,state.sent.at(-1));
    return m[0];
  };
  return state;
}
test('dashboard keeps only fixed labels, handles a deferred PA check and expires FL independently',()=>{
  const report={at:now,machines:['Jarvis','PA PC','FL PC','tradingserver'].map(machine=>({
    machine,observed:machine==='FL PC'?now-720*60000:now,partial:false,restart:false,summary:'private detail'
  })),items:[{machine:'Jarvis',kind:'app',level:'recommended',name:'private detail',key:'Tailscale'}],deferred:true};
  const h=health();
  const rows=agent.dashboard(h,report,now);
  assert.deepEqual(rows.map(m=>m.state),['review','unknown','unknown','clear']);
  assert.match(rows[0].notes.join(' '),/affect remote access/);
  assert.equal(rows[1].minutes,null);
  assert.match(rows[1].notes.join(' '),/deferred/);
  assert.match(rows[2].notes.join(' '),/expired/);
  assert.doesNotMatch(JSON.stringify(rows),/private detail|Tailscale|confirm maintenance/);
  assert.ok(agent.dashboard(h,null,now).every(m=>m.state==='unknown'));
  assert.ok(agent.dashboard(h,report,now+86400000).every(m=>m.state==='unknown'));
});
test('startup invalidates pre-boot scans, including stale restart flags and offers',()=>{
  const h=health();
  const report={at:now-3600000,machines:[{machine:'tradingserver',partial:false,restart:true}],
    items:[{machine:'tradingserver',level:'urgent',key:'tailscale'}]};
  h.machines[2].bootEstimate=now-600000;
  const rows=agent.dashboard(h,report,now);
  assert.equal(rows[3].state,'unknown');
  const text=agent.brainAnswer('check all my machines',rows);
  assert.match(text,/Scan predates startup.*Restart unknown/);
  assert.doesNotMatch(text,/pending|urgent|Tailscale/i);
  h.machines[2].observed=now+1;
  assert.equal(agent.dashboard(h,report,now)[3].healthMinutes,null);
});
test('newer Ubuntu receipts replace stale counts without fabricating an all-clear',()=>{
  const report={at:now-60000,machines:[{machine:'tradingserver',restart:true,counts:{at:now-60000,packages:24,security:7}}],items:[]};
  const h=health(),ts=()=>agent.dashboard(h,report,now)[3];
  assert.equal(ts().state,'attention');
  h.machines[2].readings.push({key:'ts.packages',counts:{at:now,packages:17,security:0,fromList:true},restart:false});
  assert.equal(ts().state,'unknown');
  assert.match(ts().notes.join(' '),/17 packages.*counts only.*No restart flag/);
  assert.equal(agent.dashboard(null,report,now+86400000)[3].state,'unknown');
});
test('partial server scans use dated health counts without clearing a restart or hiding named offers',async t=>{
  const f=fixture(t),h=f.health,host=h.machines[2];
  const source={key:'ts.packages',restart:null,counts:{at:now-120000,packages:17,security:0,fromList:true}};
  host.readings.push(source);
  const report=await scout.check({},{...f.deps,remote:async(_,op)=>{
    if(op==='status')return {ok:false};
    assert.equal(op,'updates');
    return {ok:true,out:'OS Ubuntu\nREBOOT-REQUIRED yes'};
  }});
  const summary=()=>agent.summary(report,h,now);
  const card=()=>agent.dashboard(h,report,now)[3];
  assert.match(summary(),/17 packages, 0 security labels.*2 min ago, names unknown.*restart pending/);
  assert.match(card().notes.join(' '),/17 packages.*counts only.*Restart pending/);
  assert.equal(card().state,'attention');
  for(const bad of [{fromList:false},{security:18},{at:now+1},{at:now-86400000}]){
    const saved=source.counts;
    source.counts={...saved,...bad};
    assert.match(summary(),/incomplete scan.*restart pending/);
    assert.doesNotMatch(card().notes.join(' '),/counts only/);
    source.counts=saved;
  }
  host.bootEstimate=now-60000;
  assert.doesNotMatch(summary(),/17 packages/);
  assert.doesNotMatch(card().notes.join(' '),/17 packages/);
  host.bootEstimate=now-180000;
  report.items.push({machine:'tradingserver',key:'tailscale',kind:'apt',level:'urgent'});
  assert.match(summary(),/incomplete scan.*1 urgent.*1 access sensitive/);
  assert.match(card().notes.join(' '),/Partial scan.*1 urgent.*remote access/);
  assert.equal(card().minutes,0);
});
test('queued, unknown progress and unreadable updater state block maintenance',t=>{
  const {dir}=fixture(t),result=path.join(dir,'result');
  const idle=()=>require('../discord-work').updaterIdle(dir,result);
  const queue=path.join(dir,'queue'),progress=path.join(dir,'update-progress.txt');
  assert.ok(idle());
  fs.writeFileSync(progress,'unknown step');
  assert.ok(!idle());
  fs.unlinkSync(progress);
  fs.writeFileSync(queue,'unexpected');
  assert.ok(!idle());
  fs.unlinkSync(queue);
  fs.mkdirSync(queue);
  assert.ok(idle());
  fs.writeFileSync(path.join(queue,'request'),'tools');
  assert.ok(!idle());
});
test('fleet scan separates seven Ubuntu security labels from network and runtime work',async t=>{
  const f=fixture(t);
  const packages=['krb5-locales','libgssapi-krb5-2','libkrb5-3','libkrb5support0','libk5crypto3','jq','libjq1'];
  const rows=packages.map(n=>n+'/noble-updates,noble-security 2 amd64 [upgradable from: 1]');
  for(const n of ['tailscale','libnftables1','nodejs'])rows.push(n+'/stable 2 amd64 [upgradable from: 1]');
  const out=['OS Ubuntu','REBOOT-REQUIRED yes',...rows,'APT-COMPLETE 10'].join('\n');
  const r=await scout.check({},{...f.deps,remote:async()=>({ok:true,out})});
  const msg=agent.summary(r,f.health,now);
  assert.match(msg,/tradingserver.*7 urgent.*7 OS packages.*2 access sensitive.*1 separate review.*restart pending.*desk service active/);
  assert.match(msg,/FL PC.*local install only/);
  assert.match(msg,/Jarvis.*Time Machine current/);
  assert.equal(agent.group({kind:'apt',key:'linux-image-6.8',level:'urgent'}),'restart or hardware review');
  assert.equal(agent.group({kind:'apt',key:'openssh-server',level:'urgent'}),'access sensitive');
  assert.equal(agent.group({kind:'gpu'}),'restart or hardware review');
  assert.deepEqual(f.calls,[]);
});
test('scheduled aggregate-only alerts deduplicate, retry failed delivery and never authorize',async t=>{
  const f=fixture(t);
  let security=7;
  const deps={...f.deps,workerOp:async()=>line({...f.pa,apps:[]}),remote:async(_,op)=>op==='updates'?{out:'REFUSED'}:
    {ok:true,out:JSON.stringify({private:'private detail',maintenance:{at:now,packages:24,security,reboot:true,source:'apt-list'}})}};
  const s=scout.scheduled(f.dir,()=>now,r=>agent.summary(r,f.health,now));
  const run=(digest=false,post=f.ctx.reply)=>s.run({},deps,digest,post);
  await assert.rejects(run(false,async()=>{throw Error('delivery');}));
  await run();await run();
  assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/7 security labels/);
  security=0;await run();security=7;await run();
  assert.equal(f.sent.length,2);
  await run(true);
  assert.match(f.sent[2],/Machine maintenance.*[\s\S]*24 packages, 7 security labels.*names unknown/);
  assert.doesNotMatch(f.sent.join(' ')+JSON.stringify(scout.last(f.dir)),/confirm maintenance|private detail|idleApps/);
  assert.deepEqual(f.calls,[]);
});
test('scheduled PA previews are version-specific, retry failed delivery and never issue approvals',async t=>{
  const f=fixture(t);
  const job=()=>scout.scheduled(f.dir,()=>now);
  const run=(post=f.ctx.reply)=>job().run({},f.deps,false,post);
  f.pa.idleApps=[];
  await run();
  assert.deepEqual(f.sent,[]);
  f.pa.idleApps=['VideoLAN.VLC'];
  await assert.rejects(run(async()=>{throw Error('unavailable');}));
  await run();await run();
  assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/VideoLAN.VLC.*3.0.10.*maintenance/);
  f.pa.apps[1].available='3.0.11';
  f.pa.rebootPending=true;
  await run();
  assert.equal(f.sent.length,1);
  f.pa.rebootPending=false;
  await run();
  assert.equal(f.sent.length,2);
  assert.match(f.sent[1],/3.0.11/);
  assert.doesNotMatch(f.sent.join(' ')+JSON.stringify(scout.last(f.dir)),/idleApps|confirm maintenance/);
  assert.deepEqual(f.calls,[]);
});
test('server work requires matching idle account and study reads without pausing or resuming',async()=>{
  const d={report:true,running:true,mode:'paper',version:'0.4.190',savedStop:false,hardOff:false,stopped:false,entriesEnabled:false,
    accountVerified:true,valuationMissing:false,lossLatched:false,entriesArmed:false,pendingOrderCount:0,positions:[],pendingOrders:[]};
  const research={busy:false,shadow:null,parallel:null};
  const calls=[];
  const note=extra=>agent.deskNote(async(_,op)=>{
    calls.push(op);
    const status={...d,desk:{...d,openVirtualPositions:0,research}};
    return {ok:true,out:JSON.stringify(op==='report'?{...d,...extra}:status)};
  },{});
  assert.match(await note({}),/Recheck locally/);
  assert.deepEqual(calls,['report','status']);
  for(const change of [{mode:'live'},{entriesEnabled:true},{pendingOrders:[{symbol:'private'}]},{positions:[{}]},{positions:null},{stopped:true},{running:false},
    {entriesArmed:true},{entriesArmed:undefined},{pendingOrderCount:1},{lossLatched:true},{accountVerified:false},{valuationMissing:true}]){
    const text=await note(change);
    assert.match(text,/Hold server/);
    assert.doesNotMatch(text,/private/);
  }
  for(const change of [{busy:true},{parallel:undefined},{shadow:{holding:true,pending:false}},{shadow:{holding:false,pending:true}}]){
    Object.assign(research,{busy:false,shadow:null,parallel:null},change);
    assert.match(await note({}),/Hold server/);
  }
  assert.ok(calls.every(op=>op==='status'||op==='report'));
});
test('health follows newer apt snapshots across bot restarts without extra SSH or assuming an install',async t=>{
  const f=fixture(t),file=path.join(f.dir,'receipt.json');
  let observe=agent.observer(file,()=>now);
  const snapshot=async (at,packages,security,source='apt-list',post=f.ctx.reply)=>{
    const m={at,packages,security,source,reboot:true,extra:'private detail'};
    const h=health();
    let calls=0;
    await require('../desk-research').health({},async(_,op)=>{
      calls++;assert.equal(op,'status');return {ok:true,out:JSON.stringify({maintenance:m})};
    },data=>h.machines[2].readings.push({key:'ts.packages',...scout.ubuntuFacts(data,now)}));
    assert.equal(calls,1);
    await observe(h,post);
  };
  await snapshot(now-1000,24,7);
  observe=agent.observer(file,()=>now);
  await snapshot(now-2000,18,1);
  await snapshot(now-500,17,0,'login');
  await snapshot(now+1,17,0);
  await snapshot(now-30,1,7);
  assert.equal(f.sent.length,0);
  await assert.rejects(()=>snapshot(now,17,0,'apt-list',async()=>{throw Error('delivery');}));
  await snapshot(now,17,0);await snapshot(now,17,0);
  assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/24 → 17.*7 → 0.*restart pending.*cannot verify/);
  assert.doesNotMatch(fs.readFileSync(file,'utf8')+f.sent[0],/private detail/);
});
test('one direct HQ approval, exact PA apps in order with a read-back between each, never replayed',async t=>{
  const f=fixture(t),confirm=await f.plan();
  let refreshed=0;
  f.ctx.afterVerified=async()=>{refreshed++;};
  assert.match(f.sent[0],/7zip\.7zip 26\.05\.00\.0 → 26\.06, VideoLAN\.VLC 3\.0\.9 → 3\.0\.10/);
  assert.deepEqual(f.calls,[]);
  for(const overrides of [{owner:false},{channel:'wrong'},{user:'other'},{guild:null},{attachments:1},{brain:true}])await f.send(confirm,overrides);
  for(const text of [confirm+' and restart',confirm.slice(0,-15),'confirm maintenance','confirm maintenance 0000000z backup checked'])await f.send(text);
  assert.deepEqual(f.calls,[]);
  await Promise.all([f.send(confirm),f.send(confirm)]);
  assert.match(f.sent.at(-1),/PA desktop, SSH and restart checks passed/);
  await f.send(confirm);
  assert.deepEqual(f.calls,['7zip.7zip','VideoLAN.VLC'].flatMap(id=>[['installupdate',id],['verifyupdate',id]]));
  assert.equal(refreshed,1);
  assert.equal(f.open.size,0);
});
test('no major changes, duplicate, unverified, open or skipped apps even with fresh worker inventory',async t=>{
  const f=fixture(t);
  for(const change of [{idleApps:undefined},{idleApps:[]},{wu:[{error:'private'}]},{appsError:'private'},{rebootPending:true},{rebootPending:null},
    {apps:[app('7zip.7zip','19.0','26.06')]},{apps:[app('VideoLAN.VLC','3.2','3.1')]},{apps:[app('VideoLAN.VLC','3.2','3.2.0')]},
    {apps:[app('VideoLAN.VLC'),app('VideoLAN.VLC')]},{apps:[{...app('VideoLAN.VLC'),source:'other'}]}]){
    f.pa={...windows(),...change};
    await f.send('maintenance');
    assert.doesNotMatch(f.sent.at(-1),/confirm maintenance|private/);
  }
  f.pa=windows();
  const confirm=await f.plan();
  scout.skip('7zip.7zip',scout.last(f.dir).items.filter(i=>i.machine==='PA PC'),f.dir);
  await f.send(confirm);
  assert.deepEqual(f.calls,[]);
});
test('preflight rechecks backup, power, remote access, task lock, cancellation and expiry',async t=>{
  for(const block of [
    f=>{f.health.machines[0].readings[0].level='warn';},
    f=>{f.health.machines[0].readings.push({level:'bad',key:'jarvis.ups'});},
    f=>{f.health.machines[1].readings.find(r=>r.key==='pa.sshStartup').ready=false;},
    f=>{f.health.machines[1].online=false;},f=>{f.time+=300000;},
    f=>{f.ctx.busy=()=>true;},f=>{f.ctx.blocked=()=>true;},f=>f.send('cancel maintenance'),
    f=>{f.pa.apps[0].available='26.07';},f=>{f.pa.idleApps=[];},f=>{f.pa.rebootPending=null;},
    f=>{f.ctx.verification.begin=()=>null;},f=>{f.health.at='unknown';}
  ]){
    const f=fixture(t),confirm=await f.plan();
    await block(f);await f.send(confirm);
    assert.deepEqual(f.calls,[]);
  }
});
test('uncertain or interrupted install stops the batch and leaves read-only verification pending',async t=>{
  for(const result of ['@@install restart','@@install blocked','@@install unknown','timeout','@@verified {"result":"installed","restart":null}','bad receipt']){
    const f=fixture(t),confirm=await f.plan();
    await f.send(confirm,{worker:async(op)=>{
      f.calls.push(op);
      if(result==='timeout')throw Error('private detail');
      return op==='installupdate'&&!result.startsWith('@@install')?'@@install installed':result;
    }});
    assert.equal(f.calls.filter(op=>op==='installupdate').length,1);
    assert.equal(f.open.size,result==='@@install blocked'?0:1);
    assert.doesNotMatch(f.sent.join(' '),/private detail/);
  }
});
test('loss of access or cancellation mid-flight stops before the next app and reports completed work',async t=>{
  for(const cancel of [true,false]){
    const f=fixture(t),confirm=await f.plan();
    await f.send(confirm,{worker:async(...args)=>{
      if(cancel)await f.send('cancel maintenance');
      else f.health.machines[1].online=false;
      return f.ctx.worker(...args);
    }});
    assert.equal(f.calls.length,2);
    assert.match(f.sent.at(-1),/Stopped.*7zip\.7zip 26\.06/);
  }
});
