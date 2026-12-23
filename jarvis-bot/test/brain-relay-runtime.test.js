'use strict';
require('./isolate-home');
// Dec 16 (owner): brain chat runs through the real Discord handler. Loads discord-bot.js with a fake Discord client.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Module=require('node:module'),{EventEmitter}=require('node:events');

test('a brain message runs through the HQ handler as the owner and confirmations stay in Discord',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'brain-relay-runtime-'));
  process.env.HOME=process.env.USERPROFILE=home;
  process.env.KB_DIR=path.join(home,'knowledge');
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const owner='1'.repeat(18),hq='2'.repeat(18);
  fs.writeFileSync(path.join(home,'.jarvis-bot.env'),
    'DISCORD_BOT_TOKEN=fixture\nOWNER_DISCORD_ID='+owner+'\nJARVIS_CHANNEL_ID='+hq+'\nAUTO_UPDATE=off\nJARVIS_PUSH_TOKEN=fixture');
  const posted=[];
  const channel={id:hq,guildId:'g',guild:{id:'g'},isTextBased:()=>true,sendTyping:async()=>{},
    send:async m=>{posted.push(typeof m==='string'?m:m.content);return {};}};
  const client=new EventEmitter();
  client.login=async()=>{};
  client.isReady=()=>false;
  client.channels={fetch:async id=>id===hq?channel:null};
  client.users={fetch:async id=>({id,username:'owner',bot:false})};
  let brainOptions;
  const original=Module._load;
  t.mock.method(Module,'_load',function(name,...args){
    if(name==='discord.js')return {Client:class{constructor(){return client;}},GatewayIntentBits:{},Partials:{},
      Events:{MessageCreate:'message',InteractionCreate:'interaction',ClientReady:'ready'},AttachmentBuilder:class{}};
    const loaded=original.call(this,name,...args);
    if(name==='./brain-access')return {...loaded,create:options=>{brainOptions=options;return loaded.create(options);}};
    return loaded;
  });
  t.mock.method(global,'setInterval',()=>undefined);
  t.mock.method(process,'exit',()=>assert.fail('unexpected exit'));
  let sha='a'.repeat(40);
  t.mock.method(global,'fetch',async url=>{
    if(String(url).includes('/check-runs?'))return {ok:true,json:async()=>({total_count:1,check_runs:[{name:'Hub checks',app:{slug:'github-actions'},head_sha:sha,status:'completed',conclusion:'success'}]})};
    if(String(url).includes('api.github.com'))return {ok:true,json:async()=>String(url).includes('/files?')?[]:{
      state:'open',mergeable:true,mergeable_state:'clean',base:{ref:'main'},title:'Dashboard',head:{repo:{full_name:'epondboys-dot/server-hub'},sha,ref:'demo'}}};
    assert.fail('unexpected network access '+url);
  });
  require('../discord-bot');
  assert.ok(brainOptions?.ask,'the brain gets a chat handler');

  // A merge preview is fine from the brain: it is posted in HQ and the preview comes back.
  // Dec 16: the brain gets a short spoken-style answer plus the full HQ reply.
  const reply=await brainOptions.ask('Merge 116',{}, {viewer:owner}),answer=reply.full;
  assert.match(reply.text,/confirm merge pr 116/,'the short answer keeps the confirm step');
  assert.equal(posted[0],'🧠 **From the brain:** Merge 116');
  assert.match(posted[1],/PR #116.*confirm merge pr 116/s);
  assert.match(answer,/PR #116.*confirm merge pr 116/s);

  // The confirmation itself is held: nothing posted, nothing merged.
  posted.length=0;
  assert.match((await brainOptions.ask('confirm merge pr 116',{}, {viewer:owner})).text,/OK in Discord.*confirm merge pr 116/);
  assert.deepEqual(posted,[]);

  for(const phrase of ['please confirm merge 76-84 and update','install pa update 7zip.7zip','reboot pa pc','test crease','checkpoint sixes']){
    assert.match((await brainOptions.ask(phrase,{}, {viewer:owner,spoken:true})).text,/OK in Discord/);
    assert.deepEqual(posted,[]);
  }
  // Not an owner: no fallback answer either.
  await assert.rejects(brainOptions.ask('Merge 116',{}, {viewer:'3'.repeat(18)}),/Not an owner/);
  assert.deepEqual(posted,[]);
  const receive=client.listeners('message')[0];
  const msg={content:'autopilot overnight',author:{id:owner,bot:false},guild:channel.guild,
    channel,channelId:hq,attachments:new Map(),mentions:{has:()=>false}};
  await receive(msg);
  assert.match(posted.at(-1),/No eligible|Overnight trials are available/);
  await receive({...msg,brain:true,content:'confirm autopilot overnight'});
  assert.match(posted.at(-1),/require the exact command in owner HQ/);
});
