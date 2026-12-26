'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {questions,quiz,count,suite,check}=require('../nightly-check');
const cfg={OLLAMA_AGENT_MODEL:'current',OLLAMA_FAST_MODEL:'fast',OLLAMA_VISION_MODEL:'eyes'};
const version='a'.repeat(40);
const summary='# tests 2\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n';
test('self-test pins installed revision and isolates checkout, environment, temp and HOME even on failure',async()=>{
  let root;
  const run=async(cmd,args,opts)=>{
    root=opts.env.HOME;
    assert.notEqual(root,os.homedir());
    assert.equal(root,opts.env.USERPROFILE);
    assert.equal(root,opts.env.TMPDIR);
    assert.deepEqual(Object.keys(opts.env).sort(),['GIT_CONFIG_NOSYSTEM','GIT_TERMINAL_PROMPT','HOME','PATH','TEMP','TMP','TMPDIR','USERPROFILE']);
    if(args.includes('checkout')){
      assert.equal(args.at(-1),version);
      fs.mkdirSync(path.join(root,'copy','jarvis-bot','test'),{recursive:true});
    }
    if(cmd===process.execPath){
      assert.equal(opts.cwd,path.join(root,'copy','jarvis-bot'));
      assert.equal(opts.timeout,600000);
      throw Error('timeout');
    }
  };
  await assert.rejects(suite('repo',version,run),/timeout/);
  assert.equal(fs.existsSync(root),false);
  await assert.rejects(suite('repo','main',run),/unknown revision/);
  assert.equal(count(summary),1);
  for(const t of ['',summary+summary,summary.replace('tests 2','tests 3'),summary.replace('fail 0','fail 1')])assert.throws(()=>count(t));
});
test('knowledge probe requires a cited exact answer, posts only below 16 and never posts answer text',async()=>{
  const qs=questions(cfg),posts=[];
  assert.equal(new Set(qs.map(q=>q[0])).size,18);
  const fake=(wrong=0)=>async q=>{
    const i=qs.findIndex(row=>q.startsWith(row[1]));
    assert.ok(i>=0);
    return qs[i][2]+' [1]\n\n_Sources:_\n- [1] server-hub · '+(i<wrong?'private':i<14?'docs/COMMANDS.md':'Jarvis settings');
  };
  const deps={cfg,version,idle:()=>true,post:async s=>posts.push(s)};
  await check('quiz',{...deps,answer:fake(2)});
  assert.equal(posts.length,0);
  await assert.rejects(check('quiz',{...deps,answer:fake(3)}));
  assert.match(posts[0],/15\/18/);
  assert.doesNotMatch(posts[0],/private/);
  assert.equal(await quiz(cfg,fake(),()=>false),null);
  await assert.rejects(check('selfcheck',{...deps,test:async()=>{throw Error('private');}}));
  assert.equal(posts.length,2);
  assert.doesNotMatch(posts[1],/private/);
});
test('night checks catch up once, never run disabled or outside their slots',async()=>{
  const {create}=require('../brain-jobs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'slots-'));
  const jobs=create(dir,{}),off=create(dir,{HUB_SELF_TEST:'off',HUB_KNOWLEDGE_CHECK:'off'});
  const calls=[];
  for(const key of ['selfcheck','quiz']){
    for(const [runner,hm] of [[off,'04:15'],[off,'04:35'],[jobs,'04:25'],[jobs,'04:45'],[jobs,'04:24'],[jobs,'04:44'],[jobs,'04:44']])
      await runner.run(key,{hm,day:'2026-12-19'},()=>calls.push(hm));
  }
  assert.deepEqual(calls,['04:24','04:44']);
});

test('diagnose embedded answers without relaxing grading or retaining replies',async()=>{
  const qs=questions(cfg),posts=[];
  const examples={reload:'Do not reload',files:'librarian delete-all',undo:'Use librarian   undo now',
    learn:'02:30:00',index:'private learn status',agent:'current:other'};
  const answer=async q=>{
    const i=qs.findIndex(row=>q.startsWith(row[1])),[id,,target]=qs[i];
    return (examples[id]||target)+' [1]\n\n_Sources:_\n- [1] server-hub · '+
      (id==='index'?'private':i<14?'docs/COMMANDS.md':'Jarvis settings');
  };
  await assert.rejects(check('quiz',{cfg,version,answer,idle:()=>true,post:async s=>posts.push(s)}));
  const saved=JSON.parse(fs.readFileSync(path.join(os.homedir(),'hub','scheduled','quiz-score.json')));
  assert.equal(saved.passed,12);
  assert.deepEqual(saved.containsTarget,['reload','undo']);
  assert.match(posts[0],/Expected text present on 2 of 5 mismatches/);
  assert.doesNotMatch(JSON.stringify([posts,saved]),/private|Do not|current:other/);
});

test('knowledge checks recover one transport error, preserve misses and stop on contention',async()=>{
  const qs=questions(cfg),transport=()=>{throw Object.assign(Error('private'),{cause:{code:'ECONNRESET'}});};
  let calls=0;
  const run=await quiz(cfg,async q=>{
    if(++calls===1)transport();
    const i=qs.findIndex(row=>q.startsWith(row[1]));
    if(i===0)return 'unverified';
    return (i===1?'private':qs[i][2])+' [1]\n\n_Sources:_\n- [1] server-hub · '+
      (i===2?'private':i<14?'docs/COMMANDS.md':'Jarvis settings');
  },()=>true);
  assert.equal(calls,19);
  assert.deepEqual(run.reasons,{source:1,value:1,unverified:1});
  assert.equal(run.passed,15);
  assert.doesNotMatch(JSON.stringify(run),/private/);
  calls=0;
  await assert.rejects(quiz(cfg,()=>{calls++;transport();},()=>true));
  assert.equal(calls,2);
  assert.equal(await quiz(cfg,transport,()=>calls++===2),null);
});
