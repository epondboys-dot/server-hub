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
test('repair exam runs alone or paired on the same suite and status accepts module line numbers',async()=>{
  for(const extras of [[],['qwen3.8:27b']]){
    const s=setup();
    assert.match(await s.r.start(['repairs',...extras],cfg,{post:async()=>{}}),/Repair exam started/);
    assert.deepEqual(s.spawned[0].args.slice(1),['--models='+[cfg.OLLAMA_MODEL,...extras].join(','),'--suites=repo','--retry-repairs']);
    assert.match(s.r.status(),/preparing test cases/);
    fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'private\nrepo cases 12\nlocal repo foo-bar:34 ok\n');
    assert.ok(s.r.status().includes('1/'+(extras.length?24:12)+' cases scored'));
    assert.match(s.r.status(),/1 results so far .*foo-bar:34 ok/);
    assert.doesNotMatch(s.r.status(),/private/);
  }
});
test('status on restart shows dated aggregate repair results without starting a new exam',()=>{
  const s=setup(),dest=path.join(s.home,'hub','bakeoff');
  fs.mkdirSync(dest,{recursive:true});
  fs.writeFileSync(path.join(dest,'repair-history.json'),JSON.stringify([2,1].map(n=>({
    at:Date.UTC(2026,11,n),model:'local:a',total:15,first:n,final:7,key:'a'.repeat(64),secret:'private'
  }))));
  assert.match(s.r.status(),/2026-12-02 .*UTC\nlocal:a .*2\/15 first try .*5 recovered .*8 unresolved .*previous first try 1\/15/);
  assert.doesNotMatch(s.r.status(),/private|aaaa/);
  assert.equal(s.spawned.length,0);
});
test('judgment can test the active agent alone and never picks up an earlier report',async()=>{
  const s=setup(),posts=[],options={post:async text=>posts.push(text)};
  const settings={...cfg,OLLAMA_AGENT_MODEL:'qwen3.8:27b'};
  const starts=await Promise.all([s.r.start(['judgment'],settings,options),s.r.start(['judgment'],settings,options)]);
  assert.ok(starts.some(t=>/Judgment exam started/.test(t)));
  assert.equal(s.spawned.length,1);
  const first=s.spawned[0];
  assert.deepEqual(first.args.slice(1),['--models=qwen3.8:27b','--suites=judgment']);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'private raw output\n');
  assert.doesNotMatch(s.r.status(),/private/);
  first.c.emit('error',Error('offline'));
  first.c.emit('exit',1);
  assert.equal(posts.length,1);
  assert.equal(s.r.running(),false);
  await s.r.start(['judgment',cfg.OLLAMA_MODEL],settings,options);
  assert.notEqual(first.opts.env.JARVIS_EXAM_ID,s.spawned[1].opts.env.JARVIS_EXAM_ID);
  assert.match(s.spawned[1].args[1],/qwen3.8:27b,qwen4:35b-a3b/);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-'+first.opts.env.JARVIS_EXAM_ID+'.md'),'STALE');
  s.spawned[1].c.emit('exit',0);
  assert.doesNotMatch(posts[1],/STALE|Full report/);
});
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
  assert.match(s.r.status(),/Exam running 12 min .* 2 results so far · last: qwen4:35b-a3b hard cron-match/);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-'+s.spawned[0].opts.env.JARVIS_EXAM_ID+'.md'),'**Model exam**\n| Suite | a | b |\n\n**Head to head (same questions)**\n- code: …\n\n**Missed**\n- secret detail');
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
test('fixed exam discovers only one installed coding tag and reports stage progress',async()=>{
  const options={post:async()=>{}};
  for(const extra of [[],['coder'],['local-coder:7b']]){
    const s=setup({tags:[cfg.OLLAMA_MODEL,'local-coder:7b','remote-coder:cloud']});
    assert.match(await s.r.start(['fixed',...extra],cfg,options),extra.length?/cross-review/:/same-model/);
    assert.deepEqual(s.spawned[0].args.slice(1),['--models='+cfg.OLLAMA_MODEL+(extra.length?',local-coder:7b':''),'--suites=fixed']);
    fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'local repair scope ok\n');
    assert.ok(s.r.status().includes('1/'+(extra.length?60:30)+' stages'));
  }
  for(const others of [[],['coder:a','coder:b']]){
    const s=setup({tags:[cfg.OLLAMA_MODEL,...others]});
    assert.match(await s.r.start(['fixed','coder'],cfg,options),others.length?/Choose one/:/No other/);
    assert.equal(s.spawned.length,0);
  }
});
test('baseline runs fresh reviews and repairs together, tracking completed decisions',async()=>{
  const s=setup();
  assert.match(await s.r.start(['baseline'],cfg,{post:async()=>{}}),/Baseline started/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models='+cfg.OLLAMA_MODEL,'--suites=repo,review','--retry-repairs']);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'review checkpoint\nprivate\n');
  assert.match(s.r.status(),/1 review decisions/);
});
test('native comparison uses fixed scoring without changing normal exams',async()=>{
  const s=setup();
  assert.match(await s.r.start(['native','qwen3.8:27b'],cfg,{post:async()=>{}}),/Model defaults/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models=qwen4:35b-a3b,qwen3.8:27b','--suites=fixed','--native-thinking']);
});

test('review runs a single installed tag with bounded progress and no other suites',async()=>{
  const s=setup();
  assert.match(await s.r.start(['review','qwen3.8:27b'],cfg,{post:async()=>{}}),/Review comparison started/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models=qwen3.8:27b','--suites=review','--review-budgets']);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'review checkpoint\nprivate\n');
  assert.match(s.r.status(),/1 of up to 40 decisions recorded/);
  assert.doesNotMatch(s.r.status(),/private/);
});

test('research compares installed local models and counts finished questions',async()=>{
  const tag='inkling-2-mini:26b-a5b-nvfp4';
  const s=setup({tags:[cfg.OLLAMA_MODEL,tag,'other:cloud']});
  const start=m=>s.r.start(['research',m],cfg,{post:async()=>{}});
  assert.match(await start('other:cloud'),/require local/);
  assert.match(await start('absent'),/Not installed/);
  assert.match(await start(tag),/Research exam started/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models='+cfg.OLLAMA_MODEL+','+tag,'--suites=research']);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),tag+' research restore-1 ok\n');
  assert.ok(s.r.status().includes('1/24 simulated lookups'),s.r.status());
});
test('lab uses the configured specialist and rejects cloud tags before spawning',async()=>{
  const s=setup({tags:[cfg.OLLAMA_MODEL,'repair:local','test:cloud']});
  const start=models=>s.r.start(models,{...cfg,OLLAMA_REPAIR_MODEL:'repair:local'},{post:async()=>{}});
  assert.match(await start(['lab','test:cloud']),/local lab/);
  assert.equal(s.spawned.length,0);
  assert.match(await start(['lab']),/Coding lab started/);
  assert.deepEqual(s.spawned[0].args.slice(1),['--models='+cfg.OLLAMA_MODEL+',repair:local','--suites=lab']);
  fs.writeFileSync(path.join(s.home,'hub','bakeoff','exam-run.log'),'repair:local lab expiry ok\n');
  assert.match(s.r.status(),/1[/]24 coding trials/);
  const log=path.join(s.home,'hub','bakeoff','exam-run.log');
  for(const [marker,label] of [['lab model call',/waiting for a local model/],
    ['lab retry',/retrying/],['warm: waiting a minute',/waiting for the heat check/],
    ['lab model call',/retrying/],['repair:local lab page ok',/preparing the next trial/]]){
    fs.appendFileSync(log,marker+'\nprivate log detail\n');
    assert.match(s.r.status(),label);
    assert.doesNotMatch(s.r.status(),/private/);
  }
  fs.appendFileSync(log,'repair:local lab score ok\n'.repeat(22)+'lab finalizing\n');
  assert.match(s.r.status(),/24\/24 coding trials · finishing report/);
});
