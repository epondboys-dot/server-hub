'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {create}=require('../fleet-recovery'),scout=require('../software-updates');
const health=require('../health');
const minute=60000;
const win={wu:[],apps:[],gpu:[{name:'test'}],rebootPending:false};
function fixture(){
  const dir=fs.mkdtempSync(path.join(os.homedir(),'fleet-'));
  const f={dir,now:Date.now(),calls:[],sent:[],config:{},busy:false};
  const service={key:'ts.desk',level:'ok'};
  f.server={name:'tradingserver',online:true,bootEstimate:f.now-500*minute,readings:[service,
    {key:'ts.startup',level:'ok'},{key:'ts.paper',level:'ok'},{key:'ts.packages',restart:false},{key:'ts.research',level:'ok'}]};
  f.hosts=[f.server];
  f.desk={running:true,mode:'paper',report:true,hardOff:false,stopped:false,positions:[],pendingOrders:[],entriesEnabled:false,private:'never-store-this',
    accountVerified:true,pendingOrderCount:0,savedStop:false,version:'0.4.191',entriesArmed:false,lossLatched:false,valuationMissing:false};
  f.deps={busy:()=>f.busy,flPc:()=>f.fl,workerOp:async op=>{
    f.calls.push(op);return '@@updates '+JSON.stringify(win);
  },jarvis:async()=>{f.calls.push('mac');return {items:[],notes:[],summary:'checked'};},
  remote:async(_,op)=>{
    f.calls.push(op);
    if(op==='updates')return {ok:true,out:f.output||'OS Ubuntu\nREBOOT-REQUIRED no\nAPT-COMPLETE 0'};
    if(op==='report')return {ok:true,out:JSON.stringify(f.desk)};
    if(op==='status')return {ok:true,out:JSON.stringify({...f.desk,desk:{...f.desk,openVirtualPositions:0,
      research:{busy:false,shadow:null,parallel:null}}})};
    throw Error('unexpected desk call');
  }};
  f.reopen=()=>{f.agent=create(dir,()=>f.now);};
  f.reopen();
  f.tick=(post=m=>f.sent.push(m))=>f.agent.tick(f.config,{at:new Date(f.now).toISOString(),machines:f.hosts},f.deps,post);
  f.next=()=>{f.now+=10*minute;};
  f.boot=h=>{h.bootEstimate=f.now+minute;};
  return f;
}
test('baseline, rounded uptime jitter, bot restart and one real server boot',async()=>{
  const f=fixture();
  await f.tick();f.next();f.server.bootEstimate+=6*minute;await f.tick();
  assert.deepEqual(f.calls,[]);
  f.boot(f.server);f.next();f.busy=true;await f.tick();
  f.reopen();f.busy=false;
  await Promise.all([f.tick(),f.tick()]);f.next();await f.tick();
  assert.deepEqual(f.calls,['updates','report','status']);
  assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/SSH responding.*desk service active.*no restart flag.*0 offers.*entries off.*no positions/);
  assert.doesNotMatch(f.sent[0]+fs.readFileSync(path.join(f.dir,'recovery.json'),'utf8'),/never-store|pendingOrders/);
});
test('no scan when disabled, old samples ignored, unverified orders never result in an all-clear',async()=>{
  const f=fixture();await f.tick();f.boot(f.server);f.next();
  f.config.SOFTWARE_UPDATES='off';await f.tick();
  f.config={HEALTH_CHECKS:'off'};await f.tick();f.config={};
  f.server.observed=f.now-26*minute;await f.tick();delete f.server.observed;
  f.server.online=false;await f.tick();f.server.online=true;
  assert.deepEqual(f.calls,[]);
  f.desk.pendingOrders=[{symbol:'private'}];
  f.output='OS Ubuntu\nREBOOT-REQUIRED yes\nAPT-COMPLETE 0';
  for(let i=0;i<4;i++){await f.tick();f.reopen();f.next();}
  assert.equal(f.calls.length,6);assert.equal(f.sent.length,1);
  assert.match(f.sent[0],/restart pending.*hold server work/);
  assert.doesNotMatch(f.sent[0],/private|entries off|recovered/);
});
test('a delivery failure retries the read-only check, an expired check never restarts a machine',async()=>{
  const f=fixture();await f.tick();f.boot(f.server);f.next();
  await assert.rejects(f.tick(async()=>{throw Error('offline');}));
  f.reopen();f.next();await f.tick();assert.equal(f.sent.length,1);
  f.boot(f.server);f.next();f.busy=true;await f.tick();
  f.now+=13*60*minute;f.busy=false;await f.tick();await f.tick();
  assert.match(f.sent[1],/expired/);
  assert.deepEqual(f.calls,['updates','report','status','updates','report','status']);
});
test('Mac and PA scan one at a time and FL waits for a new local report',async()=>{
  const f=fixture();
  const machine=name=>({name,online:true,bootEstimate:f.now-1440*minute,readings:[]});
  const mac=machine('Jarvis'),pa=machine('PA PC'),fl=machine('FL PC');
  f.hosts=[mac,pa,fl];f.fl={at:f.now,updates:win};await f.tick();
  f.hosts.forEach(h=>f.boot(h));f.next();await f.tick();
  assert.deepEqual(f.calls,['updates']);assert.match(f.sent[0],/PA PC.*check SSH/);
  f.next();await f.tick();assert.deepEqual(f.calls,['updates','mac']);
  f.next();await f.tick();assert.equal(f.sent.length,2);
  f.fl.at=f.now;await f.tick();assert.match(f.sent[2],/FL PC.*reporter responding/);
  f.next();f.fl.at=f.now;f.fl.updates={...win,rebootPending:true};await f.tick();
  const saved=scout.last(f.dir);
  assert.equal(saved.machines.find(m=>m.machine==='FL PC').restart,true);
  assert.equal(saved.machines.find(m=>m.machine==='PA PC').observed,f.now-30*minute);
  assert.equal(f.sent.length,3);
});
test('slow host refresh cannot replace a newer inventory',async()=>{
  const f=fixture(),start=f.now;
  const refresh=now=>scout.refreshHost('Jarvis',{},{...f.deps,dir:f.dir,now});
  await refresh(start+minute);assert.equal(await refresh(start),null);
  assert.equal(scout.last(f.dir).machines[0].observed,start+minute);
});
test('an active service alone and missing restart data do not resolve warnings',()=>{
  const status=health._test.paperStatus;
  const good={running:true,hardOff:false,desk:{mode:'paper',stopped:false,entriesEnabled:false}};
  const history=new Map();
  const check=(...readings)=>({at:Date.now(),machines:[{name:'tradingserver',online:true,readings}]});
  for(const j of [null,{...good,running:false},{...good,hardOff:true},{...good,desk:{...good.desk,mode:'live'}}])
    assert.equal(status(j).level,'warn');
  const packages={key:'ts.packages',level:'warn',restart:true,label:'Ubuntu',value:'pending'};
  assert.equal(health.alerts(check(status(null),packages),600000,history).length,2);
  const gap=check({key:'ts.desk',level:'ok',label:'Desk',value:'active'},{...packages,level:'info',restart:null});
  assert.doesNotMatch(health.oneLine(gap)+health.format(gap),/all normal|normal range/);
  assert.deepEqual(health.alerts(gap,600000,history),[]);
  const resolved=health.alerts(check(status(good),{...packages,level:'info',restart:false}),600000,history);
  assert.equal(resolved.length,2);
  assert.match(resolved.join(' '),/restart flag cleared.*separately/);
});
test('legacy restart-only helper keeps a pending restart alongside fresh counts',async()=>{
  const calls=[],now=Date.now();
  const r=await scout.tradingserver({},{now,remote:async(_,op)=>{
    calls.push(op);
    return {ok:true,out:op==='updates'?'OS Ubuntu\nREBOOT-REQUIRED yes':
      JSON.stringify({maintenance:{at:now,source:'apt-list',reboot:false,packages:17,security:1}})};
  }});
  assert.deepEqual(calls,['updates','status']);
  assert.equal(r.restart,true);assert.equal(r.counts.security,1);assert.ok(r.notes.length);
  assert.equal(scout.parseApt('libfoo:i386/noble-security 2 i386 [upgradable from: 1]').items[0].name,'libfoo:i386');
});
test('gateway and persistence settings require explicit success, with a legacy fallback',()=>{
  const status=health._test.startupStatus;
  const good={deskEnabled:true,gatewayActive:true,gatewayEnabled:true,linger:true,tailscaleActive:true,tailscaleEnabled:true};
  assert.equal(status(good).level,'ok');
  const now=Date.now(),fresh={...good,at:now,untrusted:'private'};
  assert.equal(status({},fresh,now).level,'ok');
  assert.doesNotMatch(status({},fresh,now).value,/private/);
  for(const at of [now-30001,now+1,null])assert.notEqual(status({},{...fresh,at},now).level,'ok');
  assert.equal(status(good,{...fresh,linger:false},now).level,'warn');
  assert.equal(status({gatewayEnabled:false},fresh,now).level,'warn');
  assert.equal(status({},{...fresh,deskEnabled:'enabled'},now).level,'warn');
  assert.match(status({}).value,/unverified/);
  for(const key of Object.keys(good)){
    assert.equal(status({...good,[key]:false}).level,'warn');
    assert.equal(status({...good,[key]:'yes'}).level,'warn');
  }
});
test('Linux helper keeps valid JSON for inactive services and checks persistent startup',()=>{
  const script=fs.readFileSync(path.join(__dirname,'../../desk-remote/jarvis-desk-command.sh'),'utf8');
  const body=script.split('  health)')[1].split('\n  *)')[0].trim().replace(/;;$/,'');
  const run=(service,enabled)=>{
    const mock=[
      'set -u',
      'loginctl(){ echo yes; }',
      'systemctl(){ case "$*" in *is-enabled*) echo '+enabled+' ;; *is-active*) echo '+service+'; test '+service+' = active ;; *) exit 1 ;; esac; }',
      'df(){ printf "header\\nroot 4096 1024 3072\\n"; }',
      'cut(){ echo 0; }','nproc(){ echo 4; }',
      'awk(){ case "$*" in */proc/stat*) echo 1700000000 ;; */proc/meminfo*) echo "10 20" ;; */proc/uptime*) echo 10 ;; *) command awk "$@" ;; esac; }',
      body.replace(/    t=\$\(for z .*\n/,'    t=\n')
    ].join('\n');
    return health.parseHealth(require('node:child_process').execFileSync('bash',['-c',mock],{encoding:'utf8'}));
  };
  const up=run('active','enabled');
  assert.equal(up.bootSeconds,1700000000);
  assert.equal(health._test.startupStatus(up).level,'ok');
  const down=run('inactive','enabled-runtime');
  assert.equal(down.desk,'inactive');
  assert.equal(down.gatewayActive,false);
  assert.equal(down.deskEnabled,false);
  assert.equal(health._test.startupStatus(down).level,'warn');
});
test('a slow full scan preserves newer host results without using them for approval',async()=>{
  const f=fixture(),start=f.now-2*minute;
  await scout.refreshHost('PA PC',{},{...f.deps,dir:f.dir,now:f.now});
  const slow=await scout.check({},{...f.deps,dir:f.dir,now:start,busy:()=>true});
  assert.ok(slow.deferred);
  const saved=scout.last(f.dir);
  assert.equal(saved.machines.find(m=>m.machine==='PA PC').observed,f.now);
  assert.ok(!saved.deferred);
});
