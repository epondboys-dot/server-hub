'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {PassThrough}=require('node:stream');
test('Codex gets one prompt through a closed pipe and no event stream leaks into replies',async t=>{
  const prompt='é'.repeat(90000);
  let mode,output;
  t.mock.method(require('node:child_process'),'spawn',(_,args,opts)=>{
    assert.equal(args.at(-1),'-');
    assert.equal(opts.stdio[0],'pipe');
    assert.ok(!args.includes(prompt));
    output=args[args.indexOf('-o')+1];
    const child=new (require('node:events').EventEmitter)();
    for(const name of ['stdin','stdout','stderr'])child[name]=new PassThrough();
    let received='';
    child.stdin.on('data',d=>received+=d);
    child.stdin.on('end',()=>{
      assert.equal(received,prompt);
      child.stderr.write('Reading additional input from stdin...\n');
      child.stdout.write('{"type":"item.completed","text":"private event"}\n');
      if(mode!=='empty')fs.writeFileSync(output,'done');
      if(mode==='ok')child.stdout.write('{"usage":{"input_tokens":3,"output_tokens":4}}');
      if(mode==='limit')child.stdout.write('{"type":"turn.failed","error":{"message":"usage limit"}}');
      child.emit('close',mode==='ok'||mode==='empty'?0:1);
    });
    return child;
  });
  const run=()=>require('../tasks')._test.hooks.runCodex({},process.cwd(),prompt,false,3000,'fixture');
  mode='ok';
  assert.deepEqual(await run(),{text:'done',tokens:{in:3,out:4}});
  for(const [kind,reason] of [['limit',/usage limit/],['empty',/no final message/],['banner',/No Codex diagnostic/]]){
    mode=kind;
    await assert.rejects(run(),e=>reason.test(e.message)&&!/private event|stdin/.test(e.message));
    assert.ok(!fs.existsSync(output));
  }
});
test('PA Claude health is backwards compatible and never prints arbitrary worker text',()=>{
  const h=require('../health')._test;
  const read=j=>h.pcReadings(j,h.T({}),'pa').find(r=>r.key==='pa.claude');
  assert.equal(read({}),undefined);
  assert.match(read({claudeVersion:'2.1.1'}).value,/sign-in untested/);
  assert.match(read({claudeVersion:'private'}).value,/^version check failed$/);
});
