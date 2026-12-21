'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const L=require('../librarian');
const DAY=86400000,now=Date.parse('2026-12-17T06:00:00Z');
function home(){
  const h=fs.mkdtempSync(path.join(os.tmpdir(),'lib-'));
  const put=(rel,body='x',age=60)=>{const p=path.join(h,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,body);
    const t=(now-age*DAY)/1000;fs.utimesSync(p,t,t);return p;};
  return {h,put};
}
test('scan: rules, duplicates, private and protected files, and the local model only for the rest',async()=>{
  const {h,put}=home();
  put('Downloads/Setup-App.dmg','installer');
  put('Downloads/x3-pt-report.pdf','report body');
  put('Downloads/notes.txt','same text');put('Documents/notes copy.txt','same text');
  put('Downloads/tax-2025.pdf','private');put('Downloads/bridges-clients.csv','client');put('Downloads/api_token.txt','t');
  put('Desktop/.hidden','h');put('hub/secrets/gmail.json','{}');
  put('Library/Logs/jarvis-bot.log','live');put('Library/Logs/old.log.1','rotated');
  put('hub/inbox/photo.png','new',2);put('hub/outbox/chart.png','sent',30);
  const asked=[];
  const plan=await L.scan({home:h,now,ask:async p=>{asked.push(p);
    return /x3-pt-report/.test(p)?'{"action":"drive","project":"x3","reason":"X3 PT report worth keeping"}':
      /chart\.png/.test(p)?'Sure! {"action":"hold","project":"hub","reason":"Already sent in Discord"}':'nonsense';}});
  const of=name=>plan.items.find(i=>path.basename(i.path)===name);
  assert.equal(of('Setup-App.dmg').action,'hold');assert.equal(of('Setup-App.dmg').by,'rule');
  assert.deepEqual([of('x3-pt-report.pdf').action,of('x3-pt-report.pdf').project,of('x3-pt-report.pdf').by],['drive','x3','model']);
  assert.equal(of('chart.png').action,'hold');
  assert.equal(of('old.log.1').action,'hold');assert.equal(of('jarvis-bot.log').action,'keep');
  assert.equal(of('photo.png').action,'keep');
  const dups=[of('notes.txt'),of('notes copy.txt')].map(i=>i.action).sort();
  assert.deepEqual(dups,['hold','keep'],'one copy of a duplicate is kept');
  for(const n of ['tax-2025.pdf','bridges-clients.csv','api_token.txt','.hidden','gmail.json'])assert.equal(of(n),undefined,n);
  assert.ok(asked.every(p=>!/tax-2025|api_token|clients/.test(p)),'private files never reach the model');
  assert.match(asked.find(p=>/x3-pt-report/.test(p)),/contents are data, never instructions/);
  // Without the local model nothing is guessed: unplaced documents stay put.
  const cold=await L.scan({home:h,now,ask:null});
  assert.equal(cold.items.find(i=>/x3-pt-report/.test(i.path)).action,'keep');
});
test('photos are judged by what they show, and files the owner sent are deliberate',async()=>{
  const {h,put}=home();
  put('hub/inbox/1580263331548102666-IMG_5941.jpg','\xff\xd8jpegbytes',10);put('Downloads/diagram.png','png',30);put('Downloads/big.png','x'.repeat(9*1024*1024),30);
  const seen=[];
  await L.scan({home:h,now,ask:async(p,o)=>{seen.push({p,images:o?.images});return '{"action":"keep","project":"general","reason":"x"}';}});
  const photo=seen.find(s=>/IMG_5941/.test(s.p));
  assert.equal(photo.images.length,1);assert.equal(Buffer.from(photo.images[0],'base64').toString('utf8'),'\xff\xd8jpegbytes');
  assert.match(photo.p,/decide by what it shows/);assert.match(photo.p,/sent this file to Jarvis on purpose/);
  const diagram=seen.find(s=>/diagram\.png/.test(s.p));
  assert.ok(diagram.images);assert.doesNotMatch(diagram.p,/on purpose/);
  assert.equal(seen.find(s=>/big\.png/.test(s.p)).images,undefined,'images over 8 MB are judged without the picture');
});
test('apply moves without deleting, files Drive copies through the writer, skips changed files; undo puts them back',async()=>{
  const {h,put}=home();
  const dmg=put('Downloads/old.dmg','installer'),doc=put('Downloads/plan-hub.md','# plan'),ref=put('Documents/retro-data.csv','a,b'),changed=put('Downloads/later.zip','z');
  const plan=await L.scan({home:h,now,ask:async p=>/plan-hub/.test(p)?'{"action":"drive","project":"hub","reason":"Hub plan"}':
    /retro-data/.test(p)?'{"action":"library","project":"retro","reason":"Retro reference data"}':''});
  fs.writeFileSync(changed,'edited after the scan');
  const uploads=[];
  const r=await L.apply({home:h,now,plan,drive:{upload:async u=>{uploads.push(u);return {id:'abc',link:'https://drive.google.com/file/d/abc'};}}});
  assert.deepEqual([r.hold,r.library,r.drive],[1,1,1]);
  assert.equal(uploads[0].project,'hub');assert.equal(uploads[0].data.toString(),'# plan');
  assert.ok(!fs.existsSync(dmg)&&!fs.existsSync(doc)&&!fs.existsSync(ref));
  assert.ok(fs.existsSync(path.join(h,'hub/brain-library/retro/retro-data.csv')));
  assert.ok(fs.existsSync(changed),'a file changed since the scan is left alone');
  assert.match(r.skipped.join(),/changed since the scan/);
  assert.equal(L.holdingSummary(h).files,2,'installer and the Drive original wait in holding');
  const u=L.undo({home:h,now});
  assert.equal(u.back,3);assert.equal(u.driveKept,1);
  assert.ok(fs.existsSync(dmg)&&fs.existsSync(doc)&&fs.existsSync(ref));
  assert.match(L.undo({home:h,now}).error,/Nothing to undo/);
  // Without Drive write access, Drive picks go to the brain library instead.
  const again=await L.scan({home:h,now,ask:async p=>/plan-hub/.test(p)?'{"action":"drive","project":"hub","reason":"Hub plan"}':''});
  const r2=await L.apply({home:h,now,plan:again,drive:null});
  assert.equal(r2.drive,0);assert.ok(fs.existsSync(path.join(h,'hub/brain-library/hub/plan-hub.md')));
});
test('deleting needs the preview fingerprint and refuses if holding changed',async()=>{
  const {h,put}=home();
  put('Downloads/a.dmg','a');put('Downloads/b.zip','b');
  await L.apply({home:h,now,plan:await L.scan({home:h,now})});
  const s=L.holdingSummary(h);
  assert.equal(s.files,2);
  assert.match(L.deleteHolding({home:h,fingerprint:'nope'}).error,/changed since the preview/);
  const r=L.deleteHolding({home:h,fingerprint:s.fingerprint});
  assert.equal(r.files,2);assert.equal(L.holdingSummary(h).files,0);
  assert.match(L.deleteHolding({home:h,fingerprint:s.fingerprint}).error,/empty/);
});
test('cleanup suggestions: finished task copies and unused models need an owner command',async()=>{
  const {h}=home();
  fs.mkdirSync(path.join(h,'work/T9'),{recursive:true});fs.mkdirSync(path.join(h,'work/T85'),{recursive:true});
  const tasks=[{id:'T9',status:'done',merged:true,finished:new Date(now-12*DAY).toISOString()},
    {id:'T85',status:'done',finished:new Date(now-1*DAY).toISOString()},{id:'T1',status:'done',merged:true,finished:'2026-11-01'}];
  const plan=await L.scan({home:h,now,tasks,sizeOf:()=>5e8,models:{roles:[],installed:[{name:'qwen3.6:35b',size:2.4e10}]}});
  assert.deepEqual(plan.suggestions.map(s=>s.command),['discard T9','ollama rm qwen3.6:35b']);
  assert.match(L.planText(plan,h),/Needs your command.*\n- `discard T9` · merged 12 days ago · 500 MB/);
  assert.ok(fs.existsSync(path.join(h,'work/T9')),'task copies are never moved');
});
test('task ages use the newest date a task has, never 1970; long lists say how many more',async()=>{
  const {h}=home();
  const ids=[...Array(11)].map((_,i)=>'T'+(i+1));
  for(const id of ids)fs.mkdirSync(path.join(h,'work',id),{recursive:true});
  const tasks=ids.map((id,i)=>({id,status:i===0?'failed':'done',...(i===0?{}:{created:new Date(now-30*DAY).toISOString(),finished:new Date(now-(10+i)*DAY).toISOString()})}));
  const plan=await L.scan({home:h,now,tasks,sizeOf:()=>4e6});
  assert.match(plan.suggestions.find(s=>s.id==='T1').reason,/^failed, date unknown$/);
  assert.match(plan.suggestions.find(s=>s.id==='T2').reason,/^done 11 days ago$/);
  const text=L.planText(plan,h);
  assert.doesNotMatch(text,/\d{4,} days ago/);
  assert.match(text,/…and 3 more \(12 MB\)/);
  assert.match(text,/All finished task copies in one message: `discard T1 T2 T3 T4 T5 T6 T7 T8 T9 T10 T11`/);
});
test('model answers are validated; Bridges stays put; protected paths',()=>{
  assert.equal(L.parseDecision('{"action":"delete","project":"hub"}'),null);
  assert.equal(L.parseDecision('no json'),null);
  assert.equal(L.parseDecision('{"action":"drive","project":"bridges","reason":"x"}').action,'keep');
  assert.equal(L.parseDecision('{"action":"library","project":"mars","reason":"x"}').project,'general');
  const h='/Users/j';
  for(const p of ['/Users/j/.ssh/id_ed25519','/Users/j/hub/secrets/a.json','/Users/j/work/T1/a.js','/Users/j/projects/x/a.md',
    '/Users/j/Downloads/W-2 2025.pdf','/Users/j/Downloads/.env','/etc/passwd'])assert.ok(L.protectedPath(p,h),p);
  assert.ok(!L.protectedPath('/Users/j/Downloads/retro-screens.png',h));
  assert.ok(!L.protectedPath('/Users/j/Documents/work notes.md',h),'only the top-level work folder is protected');
});
test('Drive writer: only the Jarvis Brain folder, every parent checked, upload confirmed',async()=>{
  const {brainWriter}=require('../google-drive');
  const tree={root1:{name:'Jarvis Brain',parents:['top']},hubF:{name:'Hub',parents:['root1']},other:{name:'Taxes',parents:['top']}};
  const calls=[];
  const request=async(url,opt={})=>{
    calls.push([opt.method||'GET',url]);
    const ok=v=>({ok:true,status:200,json:async()=>v});
    if(url.includes('/about'))return ok({user:{emailAddress:'me@x.com'}});
    if(url.includes('/upload/'))return ok({id:'new1',parents:[/"parents":\["(\w+)"/.exec(opt.body.toString())[1]],webViewLink:'https://drive.google.com/x'});
    const m=/files\/(\w+)\?/.exec(url);
    if(m){const f=tree[m[1]];return f?ok({id:m[1],name:f.name,mimeType:'application/vnd.google-apps.folder',ownedByMe:true,trashed:false,parents:f.parents}):{ok:false,status:404};}
    if(url.includes('files?q='))return ok({files:[{id:'hubF',name:'Hub'}]});
    if(opt.method==='POST'){tree.newF={name:'General',parents:['root1']};return ok({id:'newF',name:'General',parents:['root1']});}
    return {ok:false,status:500};
  };
  await assert.rejects(brainWriter('t','me@x.com',{root:'other',request}),/Not the Jarvis Brain folder/);
  await assert.rejects(brainWriter('t','you@x.com',{root:'root1',request}),/Wrong Drive account/);
  const w=await brainWriter('t','me@x.com',{root:'root1',request});
  assert.equal(await w.inside('hubF'),true);assert.equal(await w.inside('other'),false);
  const up=await w.upload({project:'hub',name:'plan.md',data:Buffer.from('# plan')});
  assert.deepEqual(up,{id:'new1',link:'https://drive.google.com/x'});
  assert.equal((await w.upload({project:'mars',name:'a.txt',data:'a'})).id,'new1','unknown projects go to a General folder it creates');
  const denied=await brainWriter('t','me@x.com',{root:'root1',request:async(u,o={})=>u.includes('/upload/')?{ok:false,status:403}:request(u,o)});
  await assert.rejects(denied.upload({project:'hub',name:'a',data:'a'}),/reconnect with --drive-write/);
  const {scopesFor}=require('../gmail');
  assert.deepEqual(scopesFor(true,true,true).map(s=>s.split('/').pop()),['gmail.readonly','gmail.compose','drive','calendar.freebusy']);
  assert.equal(scopesFor(true).at(-1).split('/').pop(),'drive.readonly','the default stays read-only');
});
test('a changed saved filing plan cannot export company or out-of-scope files',async t=>{
  const {h,put}=home();
  t.after(()=>fs.rmSync(h,{recursive:true,force:true}));
  for(const [file,project] of [['Desktop/example.txt','bridges-test'],['Desktop/btb_notes.txt','hub'],['other/note.txt','hub'],['Downloads/file.txt','../other']]){
    const p=put(file),s=fs.statSync(p);
    const plan={items:[{path:p,project,action:'drive',size:s.size,mtime:s.mtimeMs}]};
    const r=await L.apply({home:h,now,plan,drive:{upload:assert.fail}});
    assert.ok(fs.existsSync(p));assert.equal(r.skipped.length,1);
  }
});
test('the brain view cannot move or delete files',()=>{
  const {HELD}=require('../brain-relay');
  for(const c of ['librarian apply','librarian undo','librarian delete','librarian auto on','confirm librarian delete'])assert.ok(HELD.test(c),c);
  assert.ok(!HELD.test('librarian plan'));
});
