'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {gate,load,parse}=require('../channel-rules');
const {createWork}=require('../channel-work');
const example=require('../jarvis-channels.example.json').channels;
const home='1573433447760928810', bridges='1578452626884796651', x3='1578453267330113736';
const b=example[bridges],x=example[x3];
const owners=b.people.slice(0,2), founder=b.people[2];
const policies=new Map(Object.entries(example));
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'channel-rules-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}

test('message gate isolates guilds, owner DMs, restricted owners and nonmembers',()=>{
  function access(channel,author,dm=false) {return gate(policies,owners,home,{channel,author,dm,mentioned:true});}
  assert.equal(access(home,owners[0]).profile,'owner');
  assert.equal(access('elsewhere',owners[0]),null);
  assert.equal(access(home,founder),null);
  assert.equal(access('dm',founder,true),null);
  assert.equal(access('dm',owners[1],true).profile,'owner');
  assert.equal(access(bridges,owners[0]),b);
  assert.equal(access(bridges,founder),b);
  assert.equal(access(x3,founder),null);
  assert.equal(access(x3,owners[0]),x);
  assert.equal(gate(new Map([[x3,{...x,people:[founder]}]]),owners,home,{channel:x3,author:founder}),null);
  assert.equal(parse(x,'plan bridges add an FAQ'),null);
  assert.equal(parse(x,'plan x3 add an FAQ').cmd,'plan');
  assert.equal(parse({...x,commands:['chat']},'plan x3 add an FAQ'),null);
});


test('founder reports respect both channel and command permissions',async t=>{
  const {founderDestinations}=require('../channel-rules');
  const status=require('../bridges-status');
  assert.deepEqual(founderDestinations(null),[]);
  assert.deepEqual(founderDestinations(new Map([...policies,['extra',{...b,commands:['chat']}]])),[bridges]);
  const file=path.join(fixture(t),'tasks.json');
  const task={repo:'bridges-app',profile:'bridges-founders',channel:bridges,status:'planned',request:'other private task'};
  fs.writeFileSync(file,JSON.stringify([
    {...task,id:'T1',request:'Current plan'},
    {...task,id:'T2',channel:'elsewhere'},
    {...task,id:'T3',profile:'owner'},
    {...task,id:'T4',repo:'x3-discord-admin-ai'},
    {...task,id:'T5',request:'password=exampleexample'}
  ]));
  const ownerRows=[{...task,id:'T6'},{...task,id:'T7',pushed:'2026-12-01'}];
  const rows=status.rowsFrom(ownerRows,file,true,bridges);
  assert.deepEqual(rows.map(t=>t.id),['T1','T5','T7']);
  assert.deepEqual(status.rowsFrom([],file,true),[]);
  const git=async()=>{throw Error('private fetch output');};
  for(const reply of [status.format(await status.queue({rows,git})),await status.digest({rows,git})]){
    assert.match(reply,/Current plan/);
    assert.match(reply,/Owner branch for review/);
    assert.doesNotMatch(reply,/private|exampleexample/);
  }
});

test('project follow-ups respect permissions and cannot become HQ operations',()=>{
  for(const rule of [b,x]){
    for(const ask of ['What’s left?','Where did we leave off?','Did the tests pass?','keep going','catch me up','what did you fix?','contiue wokring','what should we try next?']){
      assert.equal(parse(rule,ask)?.cmd,'tasks',ask);
      assert.notEqual(parse({...rule,commands:['chat']},ask)?.cmd,'tasks');
    }
    for(const ask of ['merge 86-89 and update','update jarvis','autopilot status','confirm autopilot','health','train local fast','start autopilot for all','push T1 to main']){
      assert.equal(parse(rule,ask),null,ask);
    }
    for(const ask of ['build it','try again','push T1','go ahead']) assert.equal(parse({...rule,commands:['chat']},ask),null,ask);
  }
});

test('a cancelled plan cannot become approvable when its generation finishes',async t=>{
  const root=fixture(t),repo=path.join(root,'bridges-app');
  fs.mkdirSync(repo);
  const git=args=>execFileSync('git',['-C',repo,...args],{stdio:'ignore'});
  git(['init']);git(['-c','user.name=Test','-c','user.email=test@example.invalid','commit','--allow-empty','-m','base']);
  let started,finish;
  const ready=new Promise(resolve=>{started=resolve;});
  const work=createWork({dir:path.join(root,'tasks'),projects:root,allocate:()=>'T7',context:async()=>'',
    generate:async()=>{started();return new Promise(resolve=>{finish=resolve;});}});
  const replies=[];
  const send=(cmd,author=founder)=>work(b,{author,channel:bridges},cmd,{},async text=>replies.push(text));
  const planning=send('plan bridges update the FAQ');
  await ready;
  await send('cancel T7',b.people[3]);assert.match(replies.at(-1),/of yours/);
  await send('cancel T7');finish('Edit FAQ.md');await planning;
  await send('go T7');assert.match(replies.at(-1),/of yours/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'tasks/tasks.json'))).T7.status,'cancelled');
});

test('invalid registry logs once and keeps owner-only legacy behavior',t=>{
  const file=path.join(fixture(t),'channels.json');
  for (const content of [undefined,'{','{"channels":{"bad":{"profile":"owner"}}}']) {
    if (content!==undefined) fs.writeFileSync(file,content,{mode:0o600});
    const lines=[];
    const config=load(file,home,line=>lines.push(line));
    assert.equal(config,null);assert.equal(lines.length,1);
    assert.equal(gate(config,owners,null,{author:owners[0],mentioned:true}).profile,'owner');
    assert.equal(gate(config,owners,null,{author:founder,mentioned:true}),null);
  }
  fs.writeFileSync(file,JSON.stringify({channels:Object.fromEntries(policies)}));
  assert.equal(load(file,home).size,3);
});

test('channel task lifecycle, Git branch publication and refusals stay within requester and channel',async t=>{
  const root=fixture(t),repo=path.join(root,b.projects[0]),remote=path.join(root,'remote.git');
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','--bare',remote);git('init',repo);
  git('-C',repo,'config','user.name','Test');git('-C',repo,'config','user.email','test@example.invalid');
  fs.writeFileSync(path.join(repo,'app.js'),'const title = "FAQ";');
  git('-C',repo,'add','app.js');git('-C',repo,'commit','-m','initial');git('-C',repo,'remote','add','origin',remote);
  const base=git('-C',repo,'rev-parse','HEAD');
  const messages=[];let n=1, fail=true;
  const options={dir:path.join(root,'private'),projects:root,allocate:()=> 'T'+n++,
    context:async(q,project)=>{assert.equal(project,'bridges-app');return 'FAQ';},
    generate:async(cfg,prompt,signal,build)=>{
      assert.match(prompt.at(-1).content,/app\.js/);
      if (build && fail) {fail=false;throw Error();}
      return build ? JSON.stringify({files:[{path:'app.js',content:'const title = "Questions";'}]}) : 'Edit app.js to clarify the FAQ.';
    }};
  let handle=createWork(options);
  const run=(text,author=founder,channel=bridges,rule=b)=>handle(rule,{author,channel,owner:owners.includes(author)},text,{},async msg=>messages.push([channel,msg]));
  for (const cmd of ['health','kill switch','update','merge pr 1','plan sixes ...','use bridges codex','think abc','what needs me','push crease','teach voice 123','look bridges read /private/settings','tell me about the hub','look x3 staff','write a poem about bananas']) {
    await run(cmd);assert.match(messages.at(-1)[1],/only help/);
  }
  await handle(b,{channel:bridges,author:founder,attachments:1},'plan bridges add image',{},async msg=>assert.match(msg,/only help/));
  assert.equal(n,1);
  await run('plan bridges clarify the FAQ');
  await run('What should we do next?');
  assert.match(messages.at(-1)[1],/T1.*planned[\s\S]*go T1/);
  await run('What should we do next?',owners[0]);
  assert.doesNotMatch(messages.at(-1)[1],/T1|FAQ/);
  await run('What should we do next?',founder,bridges,{...b,approve:'owner'});
  assert.doesNotMatch(messages.at(-1)[1],/go T1/);
  await run('where did we leave off?');assert.match(messages.at(-1)[1],/T1.*planned[\s\S]*app.js/);
  await run('keep going');assert.match(messages.at(-1)[1],/go T1/);
  await run('what’s left?',owners[0]);assert.doesNotMatch(messages.at(-1)[1],/FAQ|T1/);
  await run('tasks',owners[0],x3,x);assert.match(messages.at(-1)[1],/No tasks/);
  await run('go T1',owners[0]);assert.match(messages.at(-1)[1],/of yours/);
  await run('revise T1 improve the FAQ label');assert.match(messages.at(-1)[1],/T1/);
  await run('go ahead');assert.match(messages.at(-1)[1],/Could not complete/);
  handle=createWork(options);
  await run('try again');assert.match(messages.at(-1)[1],/built on jarvis\/T1/);
  await run('did the tests pass?');assert.match(messages.at(-1)[1],/Patch check passed.*Tests await review/);
  await run('push T1');assert.match(messages.at(-1)[1],/pushed/);
  assert.equal(git('-C',repo,'rev-parse','HEAD'),base);
  assert.equal(git('--git-dir',remote,'for-each-ref','--format=%(refname)'), 'refs/heads/jarvis/T1');
  assert.equal(git('--git-dir',remote,'show','jarvis/T1:app.js'),'const title = "Questions";');
  assert.deepEqual(messages.filter(([channel])=>channel!==bridges).map(([,text])=>text),['No tasks in this channel.']);
  git('clone',repo,path.join(root,x.projects[0]));
  const xwork=createWork({...options,context:async(q,project)=>{assert.equal(project,'x3-discord-admin-ai');return '';}});
  await xwork(x,{channel:x3,author:owners[0],owner:true},'plan x3 improve greeting',{},async msg=>assert.match(msg,/planned|app.js/));
  await run('plan bridges fix the title');await run('cancel T3');assert.match(messages.at(-1)[1],/cancelled/);
});

test('X3 compile-only checks suppress diagnostics, honor cancellation and distinguish unsupported files',async()=>{
  const {syntax,summary}=require('../channel-checks');
  const visible=new Map([['bot.py',{body:'pass'}]]);
  const edits=[{path:'bot.py',content:'def f('}];
  const parser=async(bin,args,input)=>{
    assert.match(bin,/x3-discord-admin-ai/);
    assert.deepEqual(args.slice(0,4),['-I','-S','-B','-c']);
    assert.match(args.at(-1),/compile\(/);
    return input==='pass'?{ok:true}:{status:1,stdout:'1\n',stderr:'private data'};
  };
  const bad=await syntax(edits,visible,null,parser);
  assert.equal(bad.retry,true);
  assert.match(bad.problem,/bot.py at line 1/);
  assert.doesNotMatch(bad.problem,/private data/);
  const missing=await syntax(edits,visible,null,async()=>({status:'ENOENT'}));
  assert.equal(missing.retry,undefined);
  assert.match(missing.problem,/unavailable/);
  await assert.rejects(syntax(edits,visible,AbortSignal.abort(),assert.fail),/abort/i);
  assert.match(summary(await syntax([{path:'page.tsx',content:'x'}],visible,null,assert.fail)),/no syntax check/);
});

test('channel syntax recovery is bounded, keeps original paths, and never executes the patch',async t=>{
  const root=fixture(t),repo=path.join(root,b.projects[0]);
  fs.mkdirSync(repo);
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  git('init');git('config','user.name','Test');git('config','user.email','test@example.invalid');
  for(const file of ['app.js','other.js'])fs.writeFileSync(path.join(repo,file),'const label="FAQ";\n');
  git('add','.');git('commit','-m','base');
  let n=0,builds=0;
  const replies=[];
  const handle=createWork({dir:path.join(root,'state'),projects:root,allocate:()=>'T'+(++n),context:async()=>'',
    generate:async(cfg,messages,signal,building)=>{
      if(!building)return 'Edit app.js to rename FAQ.';
      builds++;
      if(builds===1)return n===4?'invalid':JSON.stringify({files:[{path:'app.js',content:'const x=;'}]});
      if(n!==4)assert.match(messages.at(-1).content,/app\.js at line 1/);
      return JSON.stringify({files:[{path:n===3?'other.js':'app.js',content:n===1 || n===3?'throw Error("never executed");\n':'const y=;'}]});
    }});
  const send=text=>handle(b,{channel:bridges,author:founder},text,{},async msg=>replies.push(msg));
  for(let id=1;id<=4;id++){
    builds=0;
    await send('plan bridges rename the FAQ');await send('go T'+id);
    assert.equal(builds,2);
    if(id===1){
      assert.match(replies.at(-1),/Syntax passed on 1.*Tests await review/);
      assert.match(git('show','jarvis/T1:app.js'),/never executed/);
    }else assert.throws(()=>git('rev-parse','--verify','refs/heads/jarvis/T'+id));
  }
});

test('founder follow-ups stay with the requester, and malformed edits receive one local correction',async t=>{
  const root=fixture(t),repo=path.join(root,b.projects[0]);
  fs.mkdirSync(repo);
  const git=(...args)=>execFileSync('git',['-C',repo,...args],{stdio:'ignore'});
  git('init');git('config','user.name','Test');git('config','user.email','test@example.invalid');
  fs.writeFileSync(path.join(repo,'app.js'),'const label="FAQ";\n');
  git('add','app.js');git('commit','-m','base');
  const prompts=[],replies=[];
  let builds=0;
  const options={dir:path.join(root,'state'),projects:root,allocate:()=>'T9',context:async()=>'',
    generate:async(cfg,messages,signal,build)=>{
      prompts.push(JSON.stringify(messages));
      if(!build) return 'Check app.js for the FAQ label.';
      if(++builds===1) return 'not JSON';
      return JSON.stringify({files:[{path:'app.js',content:'const label="Help";\n'}]});
    }};
  let handle=createWork(options);
  const send=(text,author=founder)=>handle(b,{channel:bridges,author},text,{},async s=>replies.push(s));
  await send('What does the violet button do?');
  await send('tell me more',owners[0]);
  assert.doesNotMatch(prompts.at(-1),/violet/);
  await send('plan bridges change the FAQ heading');
  handle=createWork(options);
  await send('tell me more');
  assert.match(prompts.at(-1),/previousTask.*FAQ heading/);
  await send('build it');
  assert.equal(builds,2);
  assert.match(replies.at(-1),/Patch check passed/);
  assert.equal(parse({...b,commands:['chat']},'build it'),null);
  assert.equal(parse(b,'what is next on x3?'),null);
});
