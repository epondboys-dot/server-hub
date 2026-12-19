'use strict';
require('./isolate-home');
// Dec 17 (owner): "archive and delete after like 30 days". `tasks reset` archives every record, keeps a lessons note,
// starts a fresh list and deletes the archive 30 days later. The records guard must accept only this deliberate drop.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const home=os.homedir(),dir=path.join(home,'hub','tasks'),file=path.join(dir,'tasks.json'),DAY=86400000;
const statuses=['done','discarded','planned','failed','answered'];
const repos=['retro-game-platform','server-hub','bridges-app','x3-discord-admin-ai'];
const tasksFixture={next:31,tasks:Object.fromEntries([...Array(30)].map((_,i)=>{
  const id='T'+(i+1),repo=repos[i%4],status=statuses[i%5];
  return [id,{id,n:i+1,repo,status,agent:i%3?'claude':'codex',request:'private request text '+i,created:new Date(Date.UTC(2026,10,23+i%20)).toISOString(),
    ...(status==='failed'?{error:repo==='bridges-app'?'bridges client detail 555':'Codex stopped (code 1). Reading additional input from stdin...'}:{}),
    ...(i===4?{merged:true}:{})}];
})),autopilot:{calls:[],jobs:{x3:{name:'x3',repo:'x3-discord-admin-ai',until:Date.now()+3*DAY,task:'T30',count:1}}}};
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(file,JSON.stringify(tasksFixture));
fs.writeFileSync(path.join(dir,'tasks.backup-20261216-2218.json'),'{"tasks":{}}');
fs.writeFileSync(path.join(dir,'tasks.damaged-20261216-2243.json'),'{"tasks":{}}');
const tasks=require('../tasks'),archive=require('../task-archive');
const say=async(text,ctx={ownerProfile:true,channel:'hq'})=>{const out=[];await tasks.handle(text,'owner',{},s=>out.push(s),ctx);return out.join('\n');};

test('lessons hold counts and recorded reasons, never request text or Bridges/X3 detail',()=>{
  const note=archive.lessons(tasksFixture,{now:Date.UTC(2026,11,17,18)});
  assert.match(note,/^# Task lessons: T1-T30/);
  assert.match(note,/30 tasks from 2026-11-23 to 2026-12-12/);
  assert.match(note,/Merged into main: 1\. Plans that waited for a decision and were never approved or declined: 6\./);
  assert.match(note,/x Codex stopped \(code #\)\. Reading additional input from stdin/);
  assert.doesNotMatch(note,/private request text|bridges client detail|555/);
});

test('reset is owner-only, previews first, and refuses while work is running',async()=>{
  assert.match(await say('tasks reset',{ownerProfile:false,channel:'general'}),/Only the owner/);
  assert.match(await say('confirm tasks reset'),/Nothing to confirm/);
  const st=tasks._test.state();
  st.tasks.T7.status='working';
  assert.match(await say('tasks reset'),/T7 is still marked as running/);
  st.tasks.T7.status='failed';
  const preview=await say('tasks reset');
  assert.match(preview,/All 30 task records \(T1-T30\) move to an archive\. Nothing is deleted today\./);
  assert.match(preview,/The 2 leftover restore files beside the records go into the archive too/);
  assert.match(preview,/Autopilot x3 ends/);
  assert.match(preview,/New tasks continue at T31/);
  assert.match(preview,/confirm tasks reset` within 5 minutes/);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(file,'utf8')).tasks).length,30,'the preview changes nothing');
});

test('confirm archives, checks the copy, keeps lessons and starts a fresh list the guard accepts',async()=>{
  const done=await say('confirm tasks reset');
  assert.match(done,/^Done\. 30 task records are archived in `~\/hub\/tasks\/archive\/\d{4}-\d\d-\d\d` until \w+ \d+, with the 2 leftover restore files\./);
  assert.match(done,/new tasks start at T31/);assert.match(done,/Autopilot ended: x3/);
  const disk=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.deepEqual(disk.tasks,{});assert.equal(disk.next,31);assert.equal(disk.archivedThrough,30);
  assert.ok(!fs.readdirSync(dir).some(f=>f.includes('.refused-')),'the guard accepted the archived drop');
  assert.ok(!fs.readdirSync(dir).some(f=>/^tasks\.(backup|damaged)-/.test(f)),'leftovers moved into the archive');
  const [a]=archive.all(dir);
  assert.equal(a.count,30);assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(a.dir,'tasks.json'),'utf8')).tasks).length,30);
  assert.deepEqual(a.strays.sort(),['tasks.backup-20261216-2218.json','tasks.damaged-20261216-2243.json']);
  assert.ok(Date.parse(a.deleteAfter)-Date.parse(a.archivedAt)===30*DAY);
  const lessons=fs.readdirSync(path.join(home,'hub','lessons'));
  assert.equal(lessons.length,1);assert.match(lessons[0],/^tasks-T1-T30-\d{4}-\d\d-\d\d\.md$/);
  const job=tasks._test.state().autopilot.jobs.x3;
  assert.ok(job.until<=Date.now());assert.match(job.paused,/ended by the task reset/);assert.equal(job.task,undefined);
  assert.equal(tasks._test.recordsCheck(disk),null,'no "truncated" warning after a reset');
  assert.equal(tasks.integrityNote(),null);
  // The knowledge base learns the lessons note.
  const kb=require('../knowledge').lessonsMaterial();
  assert.equal(kb.length,1);assert.equal(kb[0].project,'server-hub');assert.match(kb[0].text,/Task lessons: T1-T30/);
});

test('archived numbers answer plainly; new numbers do not',async()=>{
  assert.match(await say('tasks'),/No tasks since the reset\. New tasks start at T31/);
  assert.match(await say('push T5'),/T5 was archived in the task reset/);
  assert.match(await say('discard T5 T40'),/T5 was archived[^\n]*\nNo such task: T40\./);
  assert.match(await say('tasks archive'),/30 tasks \(T1-T30\) · deleted automatically on/);
});

test('a heads-up 3 days before, `keep tasks archive` holds it, otherwise it is deleted after 30 days',async()=>{
  const [a]=archive.all(dir),at=Date.parse(a.deleteAfter);
  assert.equal(await tasks.archiveSweep({},at-10*DAY),null);
  assert.match(await tasks.archiveSweep({},at-2*DAY),/will be deleted on .*`keep tasks archive` keeps it/);
  assert.equal(await tasks.archiveSweep({},at-DAY),null,'warned once');
  assert.match(await say('keep tasks archive'),/Kept: the task archive will not be deleted automatically/);
  assert.equal(await tasks.archiveSweep({},at+DAY),null);
  assert.ok(fs.existsSync(a.dir));
  archive.update(archive.all(dir)[0],{keep:false});
  assert.match(await tasks.archiveSweep({},at+DAY),/Deleted the task archive from .* as planned \(30 tasks, T1-T30\), with its task copies\. The lessons note stays/);
  assert.ok(!fs.existsSync(a.dir));
  assert.equal(fs.readdirSync(path.join(home,'hub','lessons')).length,1,'the lessons note is kept');
});

test('the brain relay holds a reset for Discord',()=>{
  const relay=require('../brain-relay');
  const held=relay.held||relay._test?.held;
  assert.ok(held('tasks reset'));assert.ok(held('confirm tasks reset'));assert.ok(held('keep tasks archive'));
  assert.ok(!held('tasks archive'));
});
test('keep at creation bypasses protected restore files and survives the expiry sweep',async()=>{
  const st=tasks._test.state();
  st.tasks.T31={id:'T31',status:'failed',repo:'server-hub'};
  st.next=32;tasks._test.save();
  const protectedFile=path.join(dir,'tasks.backup-20261216-2218.json');
  fs.writeFileSync(protectedFile,'restore');
  assert.ok(require('../brain-relay').held('tasks reset keep'));
  assert.match(await say('tasks reset keep'),/kept indefinitely/);
  assert.match(await say('confirm tasks reset'),/indefinitely/);
  const [a]=archive.all(dir);
  assert.equal(a.keep,true);
  assert.equal(a.left,1);
  assert.equal(fs.readFileSync(protectedFile,'utf8'),'restore');
  assert.equal(await tasks.archiveSweep({},Date.now()+365*DAY),null);
  assert.match(await say('tasks archive'),/no automatic delete/);
});
test('permission denied moving an old restore file leaves it untouched',t=>{
  const p=fs.mkdtempSync(path.join(home,'denied-')),name='tasks.backup-20261216-2218.json';
  fs.writeFileSync(path.join(p,name),'restore');
  const orig=fs.renameSync;
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(from===path.join(p,name))throw Object.assign(Error(),{code:'EACCES'});
    return orig(from,to);
  });
  const a=archive.write(tasksFixture,{stateDir:p});
  assert.equal(a.left,1);
  assert.ok(archive.holds(a.dir,tasksFixture));
  assert.equal(fs.readFileSync(path.join(p,name),'utf8'),'restore');
});
