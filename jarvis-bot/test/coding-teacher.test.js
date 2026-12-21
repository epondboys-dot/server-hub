'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');

test('teacher processes receive only bounded drills, alternate, log usage and respect disabled or busy states',async t=>{
  const runs=[];
  t.mock.method(require('node:child_process'),'spawn',(bin,args,opts)=>{
    const p=new EventEmitter();
    p.stdin=new PassThrough();p.stdout=new PassThrough();p.stderr=new PassThrough();
    let prompt='';
    p.stdin.on('data',d=>{prompt+=d;});
    p.stdin.on('end',()=>{
      runs.push({bin,args,prompt});
      if(bin==='codex-test')fs.writeFileSync(args[args.indexOf('-o')+1],'truthTable');
      else p.stdout.write(JSON.stringify({result:'numberLine'}));
      p.emit('close',0);
    });
    return p;
  });
  const tasks=require('../tasks');
  const cfg={CLAUDE_BIN:'claude-test',CODEX_BIN:'codex-test'};
  const run=(facts=['direction'],allowed=true,options=cfg)=>tasks.codingLesson(options,facts,()=>allowed);
  assert.equal(await run(['arbitrary data']),null);
  assert.equal(await run(undefined,false),null);
  assert.equal(await run(undefined,true,{...cfg,BAKEOFF_BACKGROUND:'off'}),null);
  await tasks.exclusive('other job',assert.fail,async()=>assert.equal(await run(),null));
  assert.equal(runs.length,0);
  assert.deepEqual(await run(),{agent:'claude',hint:'numberLine'});
  assert.deepEqual(await run(['polarity']),{agent:'codex',hint:'truthTable'});
  assert.equal(await run(),null);
  assert.equal(runs.length,2);
  assert.equal(runs[0].args[runs[0].args.indexOf('--tools')+1],'');
  assert.ok(runs[1].args.includes('read-only')&&runs[1].args.includes('--ephemeral'));
  assert.equal(runs[1].prompt,require('../coding-teacher').prompt(['polarity']));
  assert.equal(fs.existsSync(runs[1].args[runs[1].args.indexOf('-o')+1]),false);
  const log=fs.readFileSync(tasks.USAGE_FILE,'utf8');
  assert.doesNotMatch(log,/numberLine|truthTable|Coach a junior/);
  assert.deepEqual(log.trim().split('\n').map(s=>JSON.parse(s).agent),['claude','codex']);
});
