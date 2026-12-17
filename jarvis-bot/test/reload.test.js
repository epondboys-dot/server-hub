require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {check}=require('../reload.js');
test('reload refuses broken settings or channels, allows good ones',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reload-'));
  const env=path.join(dir,'.env');
  assert.match(check(dir,env,null),/not readable/);
  fs.writeFileSync(env,'DISCORD_BOT_TOKEN=\n');
  assert.match(check(dir,env,null),/missing/);
  for(const blank of ['', '""', "''"]) {
    fs.writeFileSync(env,'DISCORD_BOT_TOKEN='+blank+'\nOWNER_DISCORD_ID=635179172918067200\n');
    assert.match(check(dir,env,null),/missing/);
  }
  fs.writeFileSync(env,'DISCORD_BOT_TOKEN=abc\nOWNER_DISCORD_ID=oops\n');
  assert.match(check(dir,env,null),/Invalid owner/);
  fs.writeFileSync(env,'DISCORD_BOT_TOKEN=abc\nOWNER_DISCORD_ID=635179172918067200\n');
  assert.equal(check(dir,env,null),null);
  const ch=path.join(dir,'.jarvis-channels.json');
  fs.writeFileSync(ch,'{"channels": {,}}',{mode:0o600});
  assert.match(check(dir,env,null),/invalid/);
  fs.writeFileSync(ch,JSON.stringify({channels:{'1573433447760928810':{profile:'owner'}}}),{mode:0o600});
  if(process.platform!=='win32') fs.chmodSync(ch,0o600);
  assert.equal(check(dir,env,null),null);
});
