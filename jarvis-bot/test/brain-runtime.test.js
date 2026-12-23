'use strict';
require('./isolate-home');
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
    'DISCORD_BOT_TOKEN=fixture\nOWNER_DISCORD_ID='+owner+'\nJARVIS_CHANNEL_ID='+hq+'\nAUTO_UPDATE=off\nJARVIS_PUSH_TOKEN=fixture');
  // A failed job record carrying private text: only its fixed label may reach Security Station.
  // AUTO_UPDATE=off turns the update check off here, so use the always-on PC checkpoint.
  const secret='ghp_fixtureSecretToken0000',stranger='9'.repeat(18);
  fs.mkdirSync(path.join(home,'hub','scheduled'),{recursive:true});
  fs.writeFileSync(path.join(home,'hub','scheduled','backup.json'),
    JSON.stringify({day:'2026-01-05',state:'failed',error:'token '+secret+' for '+stranger}));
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
  const requests=[];
  let sha='a'.repeat(40);
  const api=t.mock.method(global,'fetch',async(url,{method})=>{
    requests.push(method+' '+url);
    if(url.includes('/check-runs?'))return {ok:true,json:async()=>({total_count:1,check_runs:[{name:'Hub checks',app:{slug:'github-actions'},head_sha:sha,status:'completed',conclusion:'success'}]})};
    return {ok:true,json:async()=>url.includes('/files?')?[]:{
      state:'open',mergeable:true,mergeable_state:'clean',base:{ref:'main'},title:'Dashboard',head:{repo:{full_name:'epondboys-dot/server-hub'},sha,ref:'demo'}
    }};
  });
  const merge=content=>message({guild:{},channelId:hq,author:{id:owner,username:'tester'},mentions:{has:()=>false},
    attachments:new Map(),content,channel:{sendTyping:async()=>{},send:async m=>messages.push(m.content)}});
  await merge('social profile x @example');
  assert.match(messages.pop(),/Saved profile link/);
  await merge('social save <https://x.com/example/status/123?query=private>');
  assert.match(messages.pop(),/Link saved/);
  await merge('social save AAPL https://x.com/example/status/123');
  assert.match(messages.pop(),/tagged AAPL/);
  const status=t.mock.method(require('../desk'),'remote',async()=>({ok:false}));
  await merge('social research AAPL');
  assert.equal(status.mock.callCount(),1);
  assert.deepEqual(status.mock.calls[0].arguments.slice(1),['status',15000]);
  assert.match(messages.pop(),/Paper evidence unavailable/);
  status.mock.restore();
  await merge('social inbox');
  assert.match(messages.pop(),/example\/status\/123>/);
  assert.equal(requests.length,0);
  const worker=t.mock.method(require('../tasks'),'workerOp',async op=>{
    assert.equal(op,'updates');
    return '@@updates {"rebootPending":true}';
  });
  await merge('install pa update 7zip.7zip');
  assert.match(messages.pop(),/restart first/);
  await merge('confirm install pa update 7zip.7zip 00000000');
  assert.match(messages.pop(),/No matching/);
  assert.equal(worker.mock.callCount(),1);
  worker.mock.restore();
  {
    const scout=t.mock.method(require('../software-updates'),'check',async()=>({machines:[],items:[]}));
    const h=t.mock.method(require('../health'),'collect',async()=>null);
    const desk=t.mock.method(require('../desk'),'remote',async(_,op)=>{assert.equal(op,'report');return {ok:false};});
    await merge('check all my machines for updates');
    assert.match(messages.pop(),/Machine maintenance.*[\s\S]*No batch offered/);
    await merge('confirm maintenance 12345678 backup checked');
    assert.match(messages.pop(),/No matching maintenance approval/);
    await merge('cancel maintenance');
    assert.match(messages.pop(),/No outstanding maintenance/);
    assert.equal(scout.mock.callCount(),1);
    for(const fn of [scout,h,desk])fn.mock.restore();
  }
  await merge('Merge116');
  assert.equal(messages.length,1);
  assert.match(messages[0],/PR #116.*confirm merge pr 116/s);
  messages.length=0;
  await merge('Merger pr116');
  assert.equal(messages.length,1);
  assert.match(messages[0],/PR #116.*confirm merge pr 116/s);
  sha='b'.repeat(40);
  await merge('confirm merge116');
  assert.match(messages[1],/changed since your preview/);
  const prefix='GET https://api.github.com/repos/epondboys-dot/server-hub/';
  assert.equal(requests.length,7);
  assert.equal(requests.filter(r=>r.startsWith(prefix+'pulls/116')).length,5);
  assert.equal(requests.filter(r=>r.startsWith(prefix+'commits/'+'a'.repeat(40)+'/check-runs?')).length,2);
  api.mock.restore();
  messages.length=0;
  await ask(owner,hq);
  assert.equal(new Set(probes).size,5);
  assert.match(messages.join(' '),/ollama · running/);
  assert.doesNotMatch(messages.join(' '),/private environment/);
  const sent=[];
  const open=(id,channelId)=>message({guild:{},channelId,author:{id},mentions:{has:()=>false},
    attachments:new Map(),content:'Show my dashboard',channel:{send:async m=>sent.push(m)}});
  await open('3'.repeat(18),hq);
  await open(owner,'4'.repeat(18));
  await open(owner,hq);
  assert.equal(sent.length,1);
  assert.equal(sent[0].embeds,undefined);
  const [interact]=client.listeners('interaction');
  await interact({customId:sent[0].components[0].components[0].custom_id,isButton:()=>true,channelId:hq,
    client:{user:{id:'bot'}},message:{author:{id:'bot'}},user:{id:owner},reply:async m=>sent.push(m)});
  assert.equal(sent[1].flags,64);
  assert.equal(sent[1].components[0].components[0].options.length,9);
  t.mock.method(require('../voice-notes'),'transcribe',async()=>'Jarvis, show my mobile dashboard.');
  await message({guild:{},channelId:hq,author:{id:owner},mentions:{has:()=>false},content:'',
    attachments:new Map([['note',{contentType:'audio/ogg'}]]),
    channel:{sendTyping:async()=>{},send:async m=>sent.push(m)}});
  assert.equal(sent.at(-1).components[0].components[0].custom_id,'pocket:v1:open');
  assert.equal(sent.at(-1).embeds,undefined);
  assert.equal(probes.length,5);
  await merge('learning');
  assert.match(messages.at(-1),/Command checks 57\/57/);
  const phrase={text:'read the energy meter',source:'correction',profile:'owner',route:{intent:'action',action:'machine_health',project:'hub'}};
  require('../tasks').savePhrases([phrase]);
  const verify='verify phrase '+require('../tasks').phraseId(phrase);
  await merge(verify);
  assert.match(messages.at(-1),/Verified\./);
  assert.equal(require('../tasks').loadPhrases()[0].source,'verified');
  await merge(verify);
  assert.match(messages.at(-1),/already verified/);
  await merge('forget phrase 1');
  assert.equal(require('../tasks').loadPhrases().length,0);
  // Exercise the real Discord dispatch order with both targets pending.
  const tasks=require('../tasks');
  let release;
  const held=tasks.exclusive('fixture',assert.fail,()=>new Promise(resolve=>{release=resolve;}));
  try{
    await merge('confirm tasks reset');
    assert.match(messages.at(-1),/Nothing to confirm/);
    await merge('repair claude');
    assert.match(messages.at(-1),/confirm repair claude/);
    await merge('confirm repair codex');
    assert.match(messages.at(-1),/Nothing to confirm/);
    await merge('confirm repair');
    assert.match(messages.at(-1),/Nothing ran/);
    await merge('push sixes');
    assert.match(messages.at(-1),/confirm push sixes/);
    for(const phrase of ['confirm push','confirm push crease','confirm push sixes and restart','confirm restart pc']){
      await merge(phrase);
      assert.match(messages.at(-1),/Nothing ran/);
    }
    await merge('confirm push sixes');
    assert.match(messages.at(-1),/Queued/);
    await merge('confirm push sixes');
    assert.match(messages.at(-1),/Nothing ran/);
    await merge('clear queue');
    // The unrelated block history legitimately includes its own timestamp.
    assert.throws(()=>require('../security-station').block('deskRead'),/blocked/);
    for(const phrase of ['security station','Security status?','police station']){
      const before=messages.length;
      await merge(phrase);
      assert.equal(messages.length,before+1,'expected a new reply for '+phrase);
      const reply=messages.at(-1),list=reply.split('\n').find(l=>l.startsWith('Scheduled jobs needing attention:'));
      assert.match(reply,/Security station/);
      assert.match(reply,/latest deskRead \d{4}-/);
      assert.ok(list,'jobs line missing for '+phrase);
      assert.match(list,/^Scheduled jobs needing attention: \d+ · .*PC checkpoint/);
      assert.doesNotMatch(list,/\d{4}-\d\d-\d\d|\b\d\d:\d\d\b|failed/i);
      for(const leak of [secret,stranger,'ghp_','token ','2026-01-05'])assert.ok(!reply.includes(leak),'leak in '+phrase);
    }
    await merge('pause autopilot');
    assert.doesNotMatch(messages.at(-1),/Scheduled jobs needing attention/);
    await merge('update desk');
    assert.match(messages.at(-1),/confirm update desk/);
    await merge('cancel desk');
    assert.match(messages.at(-1),/update cancelled/);
    await merge('confirm update desk');
    assert.match(messages.at(-1),/Nothing to confirm/);
    await merge('restart desk');
    assert.match(messages.at(-1),/confirm restart desk/);
    await merge('restart pa pc');
    assert.match(messages.at(-1),/confirm restart pa pc/);
    await merge('confirm restart');
    assert.match(messages.at(-1),/Nothing restarted/);
    assert.equal(tasks.busyLabel(),'fixture');
    await merge('confirm restart pa pc');
    assert.match(messages.at(-1),/Queued/);
    await merge('do not restart pc');
    assert.match(messages.at(-1),/will not restart/);
  }finally{
    await merge('clear queue');
    release();await held;
  }
});
