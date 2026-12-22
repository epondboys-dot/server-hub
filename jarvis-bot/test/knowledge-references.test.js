'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

test('commands and current roles remain discoverable when history fills all eight vector slots',async t=>{
  const root=path.join(os.homedir(),'refs');
  process.env.KB_PROJECTS=root;
  process.env.KB_DIR=path.join(os.homedir(),'index');
  const kb=require('../knowledge'),{questions}=require('../nightly-check');
  for(const name of ['server-hub','unrelated']){
    const repo=path.join(root,name);
    fs.mkdirSync(path.join(repo,'.git'),{recursive:true});
    fs.mkdirSync(path.join(repo,'docs'));
    fs.writeFileSync(path.join(repo,'history.md'),Array.from({length:12},(_,i)=>'## Old '+i+'\nOLD_HISTORY '+i).join('\n'));
  }
  fs.copyFileSync(path.join(__dirname,'../../docs/COMMANDS.md'),path.join(root,'server-hub/docs/COMMANDS.md'));
  let prompt;
  t.mock.method(global,'fetch',async(url,opts)=>{
    if(url.endsWith('/api/show'))return Response.json({details:{family:'fixture'}});
    const body=JSON.parse(opts.body);
    if(url.endsWith('/api/embed'))return Response.json({embeddings:body.input.map(line=>
      /docs\/COMMANDS|Jarvis settings/.test(line)?[0,1]:[1,0])});
    prompt=body.messages.at(-1).content;
    return Response.json({message:{content:'fixture [1]'}});
  });
  kb.configure({OLLAMA_MODEL:'obsolete:1'});
  await kb.learn({cards:false,log(){}});
  const cfg={OLLAMA_AGENT_MODEL:'main:2',OLLAMA_FAST_MODEL:'fast:2',OLLAMA_REVIEW_MODEL:'review:2',OLLAMA_VISION_MODEL:'eyes:2'};
  kb.configure(cfg);
  const misses=[];
  for(const [id,q,target] of questions(cfg)){
    await kb.answer(q+' Give only the exact command, time or model tag and citation.','server-hub');
    const context=prompt.split('\n\n[').slice(1).filter(s=>/server-hub · (Jarvis settings|docs\/COMMANDS.md)/.test(s));
    if(!context.some(s=>s.includes(target)))misses.push(id);
    assert.doesNotMatch(prompt,/obsolete:1/);
  }
  assert.deepEqual(misses,[]);
  assert.match(await kb.answer('How do I check my current models?'),/Jarvis settings/);
  await kb.answer('Which model checks my photos?','unrelated');
  assert.doesNotMatch(prompt,/Jarvis settings|docs\/COMMANDS|main:2/);
});
