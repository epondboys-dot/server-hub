'use strict';
require('./isolate-home');
// Dec 17 (owner): "an agent checking and recommending updates ... across all machines and make it smart".
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../software-updates');
const NOW=Date.parse('2026-12-17T22:30:00Z'),DAY=86400000;
const app=(id,version,available,name=id)=>({id,version,available,name});
const winLine=w=>'@@updates '+JSON.stringify(w);
const sample={os:'Microsoft Windows 11 Pro 26H2',build:'26300.10251',rebootPending:false,
  wu:[{title:'Security Intelligence Update for Microsoft Defender Antivirus - KB2267602 (Version 1.467.49.0)',kb:'2267602',cats:['Definition Updates'],sev:'',reboot:false,driver:false},
    {title:'2026-12 Cumulative Update for Windows 11 (KB5099999)',kb:'5099999',cats:['Security Updates'],sev:'Critical',reboot:true,driver:false},
    {title:'2026-12 Cumulative Update Preview for Windows 11 (KB5099998)',kb:'5099998',cats:['Updates'],sev:'',reboot:true,driver:false},
    {title:'NVIDIA - Display - 31.0.15.5222',kb:'',cats:['Drivers'],sev:'',reboot:false,driver:true}],
  apps:[app('Git.Git','2.55.0.2','2.56.1.2','Git'),app('Tailscale.Tailscale','1.104.7','1.106.6','Tailscale'),app('Microsoft.WSL','2.7.10.0','3.0.5','Windows Subsystem for Linux'),
    app('Google.Chrome','159.0.8154.60','159.0.8154.108','Google Chrome'),app('Microsoft.WindowsInstallationAssistant','1.4.1','1.4.2','Windows 11 Installation Assistant'),
    app('Microsoft.VisualStudio.Community','18.7.3','18.13.2','Visual Studio Community 2026'),app('Microsoft.VCRedist.2015+.x64','14.52.37025.0','14.52.37029.0','Microsoft Visual C++ v14 Redistributable (x64) - 14.52.37025'),
    app('ElectronicArts.EADesktop','13.7','13.8','EA app'),app('Python.Launcher','< 3.14.7','3.15.3','Python Launcher')],
  gpu:[{name:'NVIDIA GeForce GTX 1660 SUPER',version:'32.0.16.2147',date:'2026-11-27',nv:''}]};

test('parsers read softwareupdate, apt and the Windows line, and clean what they keep',()=>{
  const mac=S.parseMac('* Label: macOS 27.3-26C62\n\tTitle: macOS 27.3, Version: 27.3, Size: 6294149KiB, Recommended: YES, Action: restart, \n\tTitle: Command Line Tools for Xcode 27.3, Version: 27.3, Size: 1KiB, Recommended: YES, \n');
  assert.deepEqual(mac.map(m=>[m.name,m.available,m.restart]),[['macOS 27.3','27.3',true],['Command Line Tools for Xcode 27.3','27.3',false]]);
  const apt=S.parseApt('OS Ubuntu 24.04.5 LTS\nREBOOT-REQUIRED yes\nopenssl/noble-updates,noble-security 3.0.13-0ubuntu3.5 amd64 [upgradable from: 3.0.13-0ubuntu3.4]\nvim/noble-updates 2:9.1 amd64 [upgradable from: 2:9.0]\n');
  assert.equal(apt.reboot,true);assert.equal(apt.items.length,2);assert.equal(apt.items[0].security,true);assert.equal(apt.items[1].security,false);
  const w=S.parseWindowsLine('noise\n'+winLine({...sample,apps:[...sample.apps,...Array(300).fill(app('X.Y','1','2'))],os:'Win\u0007dows'}));
  assert.equal(w.apps.length,200,'capped');assert.equal(w.os,'Win dows','control characters dropped');
  assert.deepEqual(w.wu[0].cats,['Definition Updates']);
  assert.equal(S.parseWindowsLine('@@updates {broken'),null);
  assert.equal(S.nvidiaVersion('32.0.16.2147'),'621.47');
});

test('the rules: security urgent, timing for hub tools, big jumps held, feature upgrades and previews skipped',()=>{
  const {items}=S.windows('PA PC',S.cleanWindows(sample),{now:NOW});
  const by=k=>items.find(i=>i.key===k||i.name===k);
  assert.equal(by('KB2267602').level,'auto');
  assert.equal(by('KB5099999').level,'urgent');assert.match(by('KB5099999').why,/restart/);
  assert.equal(by('KB5099998').level,'skip');
  assert.equal(items.find(i=>/NVIDIA - Display/.test(i.name)).level,'hold');
  assert.equal(by('Git.Git').level,'recommended');
  assert.match(by('Tailscale.Tailscale').when,/at the machine/);
  assert.equal(by('Microsoft.WSL').level,'hold');
  assert.equal(by('Google.Chrome').level,'auto');assert.equal(by('ElectronicArts.EADesktop').level,'auto');
  assert.equal(by('Microsoft.WindowsInstallationAssistant').level,'skip');
  assert.match(by('Microsoft.VisualStudio.Community').when,/between Sixes builds/);
  assert.equal(by('Python.Launcher').level,'later','bounds are not installed versions');
  assert.equal(S.classifyApp(app('Microsoft.VisualStudio.Community','17.1','18.0'),'FL PC').level,'hold');
  assert.equal(S.classifyMac({name:'macOS 28.0',available:'28.0',restart:true},27).level,'hold');
  assert.match(S.classifyMac({name:'macOS 27.3',available:'27.3',restart:true},27).when,/overnight/);
  assert.equal(S.classifyApt({name:'openssl',source:'noble-security',version:'1',available:'2',security:true}).level,'urgent');
  assert.equal(S.classifyApt({name:'linux-image-generic',source:'noble-updates',version:'1',available:'2',security:false}).restart,true);
});

test('apps that open internet files are not held when far behind; labels drop repeated versions',()=>{
  const z=S.classifyApp(app('7zip.7zip','19.00.00.0','26.06','7-Zip 19.00 (x64 edition)'),'PA PC');
  assert.equal(z.level,'urgent');assert.match(z.why,/known security holes/);
  assert.equal(S.classifyApp(app('VideoLAN.VLC','3.0.20','3.0.21','VLC media player'),'FL PC').level,'recommended');
  const text=S.format({items:[z,S.classifyApp(app('Audacity.Audacity','3.3.3','4.0.2','Audacity 3.3.3'),'PA PC'),
    S.classifyApp(app('Microsoft.DotNet.Runtime.8','8.0.14','8.0.34','Microsoft .NET Runtime - 8.0.14 (x64)'),'PA PC'),
    S.classifyWindowsUpdate({title:'Realtek Semiconductor Corp. - Bluetooth - 1/30/2018 12:00:00 AM - 1.4.1015.3002',cats:['Drivers'],driver:true},'PA PC')],notes:[]},{now:NOW});
  assert.match(text,/PA PC · 7-Zip \(x64 edition\) 19\.00\.00\.0 → 26\.06: far behind/);
  assert.match(text,/PA PC · Audacity 3\.3\.3 → 4\.0\.2:/);
  assert.match(text,/Microsoft \.NET Runtime \(x64\)\./);
  assert.match(text,/PA PC · Realtek Bluetooth driver \(1\/30\/2018\): optional/);
  assert.match(text,/Paste it when no Jarvis task is running there/);
  const mac=S.format({items:[S.classifyMac({name:'macOS 27.3',available:'27.3',restart:true},27),S.classifyMac({name:'Command Line Tools for Xcode 27.3',available:'27.3',restart:false},27)],notes:[]},{now:NOW});
  assert.match(mac,/Jarvis · macOS 27\.3:/);assert.match(mac,/Jarvis · Command Line Tools for Xcode 27\.3:/);
});

test('the graphics driver line follows the machine; the driver age decides',()=>{
  const g=d=>({name:'NVIDIA GeForce RTX 3050',version:'32.0.16.2147',date:new Date(NOW-d*DAY).toISOString().slice(0,10)});
  assert.equal(S.gpuAdvice('PA PC',g(20),[],NOW).line,'Studio');
  assert.equal(S.gpuAdvice('FL PC',g(20),[app('Valve.Steam','1','2')],NOW).line,'Game Ready');
  assert.equal(S.gpuAdvice('FL PC',g(20),[],NOW).line,'Studio');
  assert.equal(S.gpuAdvice('PA PC',g(20),[],NOW).level,'ok');
  assert.equal(S.gpuAdvice('PA PC',g(90),[],NOW).level,'later');
  assert.equal(S.gpuAdvice('PA PC',g(150),[],NOW).level,'recommended');
  assert.equal(S.gpuAdvice('PA PC',{name:'Intel UHD',version:'1',date:'2026-01-01'},[],NOW),null);
});

test('check: all four machines, busy and missing readings explained, skips remembered, urgent said once',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'swu-'));
  const deps={dir,now:NOW,
    jarvis:async()=>({items:[S.classifyMac({name:'macOS 27.3',available:'27.3',restart:true},27)],notes:[]}),
    tradingserver:async()=>({items:S.parseApt('openssl/noble-security 2 amd64 [upgradable from: 1]').items.map(S.classifyApt),notes:[]}),
    workerOp:async op=>{assert.equal(op,'updates');return 'x\n'+winLine(sample);},
    flPc:()=>({at:NOW-DAY/4,updates:sample})};
  const r=await S.check({},deps);
  assert.ok(['Jarvis','PA PC','FL PC','tradingserver'].every(m=>r.items.some(i=>i.machine===m)));
  assert.match(S.format(r),/FL PC · 360 min ago/);
  const text=S.format(r,{now:NOW});
  assert.match(text,/🔴 Urgent/);assert.match(text,/tradingserver · openssl/);assert.match(text,/Line: Game Ready/);
  assert.ok(text.includes("'Git.Git@2.56.1.2','Microsoft.VCRedist.2015+.x64@14.52.37029.0'"));
  assert.ok(text.includes('winget upgrade --source winget --exact --id $id --version $version --silent --disable-interactivity'));
  assert.ok(text.includes('if ($LASTEXITCODE -ne 0)'));
  assert.doesNotMatch(text,/accept-package-agreements|allow-reboot|Python\.Launcher@/);
  assert.doesNotMatch(text.split('Paste at the PC')[1].split('\n')[0],/WSL|Tailscale|VisualStudio/,'held and timed items are never in the paste line');
  const alert=S.newUrgent(r,dir);
  assert.match(alert,/Urgent updates/);assert.match(alert,/Cumulative Update/);
  assert.equal(S.newUrgent(await S.check({},deps),dir),null,'each urgent version is announced once');
  assert.match(S.skip('tailscale',r.items,dir),/Skipped until a newer version appears: PA PC · Tailscale 1\.106\.6, FL PC · Tailscale 1\.106\.6/);
  assert.ok((await S.check({},deps)).items.filter(i=>i.key==='Tailscale.Tailscale').every(i=>i.level==='skip'));
  const busy=await S.check({},{...deps,busy:()=>'T90'});
  assert.match(busy.notes.join('\n'),/PA PC: skipped while T90 runs/);
  const old=await S.check({},{...deps,workerOp:async()=>"Not an allowed worker command: 'updates'"});
  assert.match(old.notes.join('\n'),/worker updates itself tonight/);
});

test('Jarvis: macOS from softwareupdate; Ollama advice depends on how it is installed',async()=>{
  const exec=async cmd=>cmd.endsWith('softwareupdate')?{ok:true,out:'\tTitle: macOS 27.3, Version: 27.3, Size: 1KiB, Recommended: YES, Action: restart, \n',err:''}:{ok:true,out:'27.2.1',err:''};
  const fetchJson=async url=>url.includes('github')?{tag_name:'v0.40.23'}:{version:'0.40.21'};
  const app=await S.jarvis({},{exec,fetchJson,exists:()=>false});
  assert.equal(app.items[0].name,'macOS 27.3');
  const o=app.items.find(i=>i.key==='ollama');
  assert.match(o.when,/kickstart -k system\/com\.pondboys\.ollama/);assert.match(o.why,/does not update itself here/);
  const brew=await S.jarvis({},{exec,fetchJson,exists:()=>true});
  assert.match(brew.items.find(i=>i.key==='ollama').when,/update tools/);
  const current=await S.jarvis({},{exec,fetchJson:async url=>url.includes('github')?{tag_name:'v0.40.21'}:{version:'0.40.21'},exists:()=>false});
  assert.equal(current.items.some(i=>i.key==='ollama'),false);
});

test('the FL PC push may carry update readings; the intake keeps them apart from health',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'intake-'));
  const intake=require('../health-intake');
  assert.equal(intake.accept('fl-pc','@@health {"cpuLoad":5}\n'+winLine(sample),{dir,now:NOW}),'ok');
  assert.equal(intake.latestUpdates('fl-pc',{dir}).updates.apps.length,sample.apps.length);
  assert.equal(intake.latest('fl-pc',{dir}).health.cpuLoad,5);
  assert.equal(intake.accept('fl-pc',winLine(sample),{dir,now:NOW}),'ok (updates)');
  assert.equal(intake.accept('fl-pc','nothing',{dir,now:NOW}),'no reading');
});

test('schedule, worker and desk scripts know the scout',()=>{
  const jobs=require('../brain-jobs');
  const sched=(jobs.schedule||jobs._test?.schedule)({});
  assert.deepEqual(sched.swupdates,['Software updates digest','17:40','Sun']);
  assert.deepEqual(sched.swurgent,['Urgent software updates','12:10']);
  assert.equal((jobs.schedule||jobs._test?.schedule)({SOFTWARE_UPDATES:'off'}).swupdates[1],false);
  const root=path.join(__dirname,'..','..');
  assert.match(fs.readFileSync(path.join(root,'pa-pc-worker','jarvis-worker.ps1'),'utf8'),/\|inventory\|updates\|/);
  assert.match(fs.readFileSync(path.join(root,'desk-remote','jarvis-desk-command.sh'),'utf8'),/\n  updates\)  # read-only/);
  assert.match(fs.readFileSync(path.join(root,'fl-pc','jarvis-health-push.ps1'),'utf8'),/@@updates/);
});

test('stale, partial and unavailable scans never clear a machine or expose diagnostics',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stale-'));
  const fail=async()=>{throw Error('private detail');};
  for(const at of [undefined,NOW-3*DAY,NOW+1]){
    const r=await S.check({},{now:NOW,dir,flPc:()=>({at,updates:{...sample,rebootPending:true}}),
      workerOp:async()=>'private detail',jarvis:fail,tradingserver:fail});
    assert.deepEqual(r.items,[]);
    assert.match(S.format(r),/Partial scan/);
    assert.doesNotMatch(JSON.stringify(r)+S.format(r),/private detail|Nothing needs|restart pending|winget upgrade/);
    assert.deepEqual(S.last(dir),r);
  }
  const w=S.cleanWindows(S.cleanWindows({wu:[{error:'private detail'}],appsError:'private detail'}));
  assert.equal(w.rebootPending,null);
  const report=S.windows('PA PC',w);
  assert.match(report.summary,/restart unknown.*Windows scan incomplete.*apps unknown/);
  assert.doesNotMatch(JSON.stringify(w),/private detail/);
});

test('no install line for malformed, unbounded or cross-major versions',()=>{
  for(const [from,to] of [['2.1','2.2;restart'],['1.2','2.0'],['< 2.0','2.3'],['2.4','2.5\nexit']]){
    const text=S.format({items:[{machine:'PA PC',kind:'app',name:'Tool',key:'Tool.Id',level:'recommended',from,to}]});
    assert.doesNotMatch(text,/winget upgrade/);
  }
});
test('pending restarts and package scan completeness are distinct from update offers',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pending-'));
  const r=await S.check({},{dir,now:NOW,workerOp:async()=>winLine({...sample,rebootPending:true,bios:'3.M2',sevenZip:'26.06'}),
    flPc:()=>{throw Error('private');},remote:async()=>({ok:true,out:'OS Linux\nREBOOT-REQUIRED no\nAPT-COMPLETE 0\n'}),
    exec:async()=>({ok:true,out:''}),fetchJson:async()=>({})});
  const text=S.format(r);
  assert.match(text,/PA PC · .*restart pending.*7-Zip executable 26.06.*BIOS 3.M2/);
  assert.match(text,/cached package lists · no restart flag/);
  assert.doesNotMatch(text,/Paste at the PC|private/);
  assert.match(text,/could not compare Ollama/);
  for(const out of ['OS Linux','OS Linux\nREBOOT-REQUIRED no\nAPT-COMPLETE 1']){
    assert.ok((await S.tradingserver({},{remote:async()=>({ok:true,out})})).notes.length);
  }
});

test('busy PA digest resumes once across bot restarts without repeating fleet scans',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pa-due-'));
  let now=NOW,work='T86',calls=0;
  const deps={now,busy:()=>work,workerOp:async op=>{assert.equal(op,'updates');calls++;return winLine(sample);},
    flPc:()=>({at:now,updates:sample}),jarvis:async()=>({items:[],notes:[]}),tradingserver:async()=>({items:[],notes:[]})};
  const posts=[],post=m=>posts.push(m);
  const start=()=>S.scheduled(dir,()=>now);
  assert.equal(await start().run({},deps,true,post),'partial');
  assert.match(posts[0],/when idle within 12 hours/);
  const job=start();
  await job.tick({},deps,post);
  work=null;
  now+=60000;
  await job.tick({SOFTWARE_UPDATES:'off'},deps,post);
  assert.equal(calls,0);
  await Promise.all([job.tick({},deps,post),job.tick({},deps,post)]);
  await start().tick({},deps,post);
  assert.equal(calls,1);
  assert.equal(posts.length,2);
  assert.match(posts[1],/PA PC · build/);
  assert.doesNotMatch(posts[1],/FL PC/);
  const snapshot=S.last(dir);
  assert.equal(snapshot.deferred,false);
  assert.equal(snapshot.machines.find(m=>m.machine==='PA PC').observed,now);
  assert.equal(snapshot.machines.find(m=>m.machine==='FL PC').observed,NOW);
  assert.equal(snapshot.at,NOW);
  assert.ok(snapshot.items.some(i=>i.machine==='PA PC'));
  assert.ok(snapshot.items.some(i=>i.machine==='FL PC'));
});
test('failed alert delivery never silences a version and expired scans do not run',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pa-alert-'));
  let now=NOW;
  const deps={now,busy:()=>null,workerOp:async()=>winLine(sample),flPc:()=>null,
    jarvis:async()=>({items:[],notes:[]}),tradingserver:async()=>({items:[],notes:[]})};
  const job=S.scheduled(dir,()=>now);
  await assert.rejects(job.run({},deps,false,async()=>{throw Error('offline');}),/offline/);
  const posts=[];
  await job.run({},deps,false,text=>posts.push(text));
  await job.run({},deps,false,text=>posts.push(text));
  assert.equal(posts.length,1);
  await job.run({},{...deps,busy:()=> 'private'},false,assert.fail);
  now+=DAY;
  await job.tick({},{...deps,workerOp:assert.fail},assert.fail);
  assert.doesNotMatch(JSON.stringify(S.last(dir)),/private/);
});

test('fresh restricted counts distinguish delivery from incomplete inventory and real gaps',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'counts-'));
  const job=S.scheduled(dir,()=>NOW);
  const good={at:NOW,packages:23,security:1,reboot:true,source:'apt-list'};
  const deps={now:NOW,workerOp:async()=>winLine(sample),flPc:()=>({at:NOW,updates:sample}),
    jarvis:async()=>({items:[],notes:[]}),tradingserver:async()=>S.ubuntuFacts(good,NOW)};
  const posts=[];
  const run=patch=>job.run({},{...deps,...patch},true,text=>posts.push(text));
  assert.equal(await run({}),'counts-only');
  assert.match(posts[0],/Ubuntu package list 23.*restart pending.*partial/);
  assert.equal(S.last(dir).machines.at(-1).partial,true);
  for(const patch of [{at:NOW-DAY-1},{security:24},{reboot:null},{source:'cache'}])
    assert.equal(await run({tradingserver:async()=>S.ubuntuFacts({...good,...patch},NOW)}),'partial');
  assert.equal(await run({flPc:()=>null}),'partial');
  assert.equal(await run({busy:()=>true}),'partial');
  assert.equal(await run({workerOp:async()=>{throw Error();}}),'partial');
});
