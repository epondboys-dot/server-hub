'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {gate,load,parse}=require('../channel-rules');
const {createWork}=require('../channel-work');
const example=require('../jarvis-channels.example.json').channels;
const home='100000000000000001', bridges='100000000000000002', x3='100000000000000003';
const b=example['1578452626884796651'],x=example['1578453267330113736'];
const owners=b.people.slice(0,2), founder=b.people[2];
const policies=new Map([[home,{profile:'owner'}],[bridges,b],[x3,x]]);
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
  await run('tasks',owners[0],x3,x);assert.match(messages.at(-1)[1],/No tasks/);
  await run('go T1',owners[0]);assert.match(messages.at(-1)[1],/of yours/);
  await run('revise T1 improve the FAQ label');assert.match(messages.at(-1)[1],/T1/);
  await run('go T1');assert.match(messages.at(-1)[1],/Could not complete/);
  handle=createWork(options);
  await run('retry T1');assert.match(messages.at(-1)[1],/built on jarvis\/T1/);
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
