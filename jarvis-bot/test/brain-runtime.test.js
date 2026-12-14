'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Module=require('node:module'),{EventEmitter}=require('node:events');

test('Discord entry registers polling and restricts service readings to the HQ owner',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'brain-runtime-'));
  process.env.HOME=process.env.USERPROFILE=home;
  process.env.KB_DIR=path.join(home,'knowledge');
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const owner='1'.repeat(18),hq='2'.repeat(18);
  fs.writeFileSync(path.join(home,'.jarvis-bot.env'),
    'DISCORD_BOT_TOKEN=fixture\nOWNER_DISCORD_ID='+owner+'\nJARVIS_CHANNEL_ID='+hq+'\nAUTO_UPDATE=off');
  const client=new EventEmitter(),timers=[],probes=[],messages=[];
  client.login=async token=>assert.equal(token,'fixture');
  client.isReady=()=>false;
  const original=Module._load;
  t.mock.method(Module,'_load',function(name,...args){
    if(name==='discord.js')return {Client:class{constructor(){return client;}},GatewayIntentBits:{},Partials:{},
      Events:{MessageCreate:'message',InteractionCreate:'interaction',ClientReady:'ready'}};
    return original.call(this,name,...args);
  });
  t.mock.method(global,'setInterval',(fn,ms)=>{timers.push({fn,ms});return undefined;});
  t.mock.method(global,'fetch',()=>assert.fail('unexpected network access'));
  t.mock.method(require('node:child_process'),'execFile',(cmd,args,opts,done)=>{
    assert.equal(cmd,'/bin/launchctl');
    probes.push(args[1]);
    done(null,'state = running\nprivate environment');
  });
  t.mock.method(process,'exit',()=>assert.fail('unexpected exit'));
  require('../discord-bot');
  assert.deepEqual(timers.map(t=>t.ms).sort((a,b)=>a-b),[30000,60000,600000]);
  const [message]=client.listeners('message');
  const ask=(id,channelId)=>message({guild:{},channelId,author:{id},mentions:{has:()=>false},
    attachments:new Map(),content:'How is your brain doing?',
    channel:{sendTyping:async()=>{},send:async m=>messages.push(m.content)}});
  await ask('3'.repeat(18),hq);
  await ask(owner,'4'.repeat(18));
  assert.equal(probes.length,0);
  assert.equal(messages.length,0);
  await ask(owner,hq);
  assert.equal(new Set(probes).size,5);
  assert.match(messages.join(' '),/ollama · running/);
  assert.doesNotMatch(messages.join(' '),/private environment/);
});
