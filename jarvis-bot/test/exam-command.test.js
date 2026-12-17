'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const {create}=require('../exam-command');
function setup({tags=['qwen4:35b-a3b','qwen3.8:27b']}={}){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'examcmd-')),co=path.join(home,'projects','server-hub','jarvis-bot');
  fs.mkdirSync(path.join(co,'test'),{recursive:true});fs.writeFileSync(path.join(co,'model-exam.js'),'');
  const spawned=[];let t=Date.parse('2026-12-17T17:00:00Z');
  const spawn=(cmd,args,opts)=>{const c=new EventEmitter();c.killed=null;c.kill=s=>{c.killed=s;};spawned.push({cmd,args,opts,c});return c;};
  const r=create({spawn,home,fetchTags:async()=>tags,now:()=>t});
  return {home,co,r,spawned,advance:m=>{t+=m*60000;}};
}
const cfg={OLLAMA_MODEL:'qwen4:35b-a3b'};
test('exam: checks, starts one run against the brain, reports and posts the result',async()=>{
  const s=setup(),posts=[];const post=async x=>{posts.push(x);};
  assert.match(await s.r.start([],cfg,{post}),/Name a model/);
  assert.match(await s.r.start(['flint:40b'],cfg,{post}),/Not installed: flint:40b/);
  assert.match(await s.r.start(['qwen3.8:27b'],cfg,{post,busy:()=>'T90'}),/Busy with T90/);
  assert.match(await s.r.start(['bad name!'],cfg,{post}),/does not look like a model/);
  assert.match(await s.r.start(['qwen3.8:27b'],cfg,{post}),/Exam started: qwen4:35b-a3b vs qwen3.8:27b/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models=qwen4:35b-a3b,qwen3.8:27b']);
  assert.equal(s.spawned[0].opts.cwd,s.co);
  assert.match(await s.r.start(['qwen3.8:27b'],cfg,{post}),/already running/);
  fs.appendFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'qwen4:35b-a3b code parse-clock 7/7\nqwen4:35b-a3b hard cron-match 10/10\n');
  s.advance(12);
  assert.match(s.r.status(),/Exam running 12 min .* 2 answers so far · last: qwen4:35b-a3b hard cron-match/);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-2026-12-17.md'),'**Model exam**\n| Suite | a | b |\n\n**Head to head (same questions)**\n- code: …\n\n**Missed**\n- secret detail');
  s.advance(40);s.spawned[0].c.emit('exit',0);await new Promise(r=>setImmediate(r));
  assert.match(posts[0],/Exam finished\*\* · qwen4:35b-a3b vs qwen3.8:27b · 52 min\n\*\*Model exam\*\*[\s\S]*Head to head/);
  assert.doesNotMatch(posts[0],/secret detail/,'the misses stay in the file');
  assert.match(s.r.status(),/No exam running/);
});
test('exam: stop, a failed run, and a checkout without the exam',async()=>{
  const s=setup(),posts=[];
  await s.r.start(['qwen3.8:27b'],cfg,{post:async x=>posts.push(x)});
  assert.equal(s.r.stop(),'Stopping the exam.');assert.equal(s.spawned[0].c.killed,'SIGTERM');
  s.spawned[0].c.emit('exit',null);await new Promise(r=>setImmediate(r));
  assert.match(posts[0],/The exam stopped/);
  assert.equal(s.r.stop(),'No exam running.');
  fs.rmSync(path.join(s.co,'test'),{recursive:true});
  assert.match(await s.r.start(['qwen3.8:27b'],cfg,{post:async()=>{}}),/Send `update` first/);
});
test('the brain view cannot start or stop exams',()=>{
  const {HELD}=require('../brain-relay');
  assert.ok(HELD.test('exam qwen3.8:27b'));assert.ok(HELD.test('exam stop'));assert.ok(!HELD.test('exam status'));assert.ok(!HELD.test('exam'));
});
