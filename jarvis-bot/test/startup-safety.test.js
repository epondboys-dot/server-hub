'use strict';
require('./isolate-home');
// The Dec 15 update (06a4a22) was rolled back after the new bot stopped silently within the updater's 45 s check.
// Startup index work now waits until the bot has been up a while, and a rollback records how the bot exited.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const home=fs.mkdtempSync(path.join(os.tmpdir(),'startup-safety-'));
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
process.env.HOME=process.env.USERPROFILE=home;
process.env.KB_DIR=path.join(home,'kb');
process.env.KB_PROJECTS=path.join(home,'projects');
const kb=require('../knowledge');
const lock=path.join(home,'kb','learn-lock.sqlite');

test('startup index rebuild waits until the bot has been up past the update check',async t=>{
  t.mock.method(global,'fetch',()=>assert.fail('no Ollama call expected'));
  const waits=[];
  const result=await kb.reindex({startup:true,wait:async ms=>{
    waits.push(ms);
    assert.equal(fs.existsSync(lock),false,'index work started before the startup wait');
    assert.match(kb.recoveryStatus(),/waiting 2m after startup/);
  }});
  assert.deepEqual(waits,[120000]);
  assert.ok(waits[0]>45000,'must outlast the updater stay-up check');
  assert.deepEqual(result,{unchanged:true});
  assert.ok(fs.existsSync(lock));
});

test('startup rebuild defers when busy after waiting and an update cancels it during the wait',async()=>{
  const waits=[];
  let idle=false;
  const result=await kb.reindex({startup:true,idle:()=>idle,wait:async ms=>{waits.push(ms);if(waits.length===2)idle=true;}});
  assert.deepEqual(waits,[120000,60000]);
  assert.deepEqual(result,{unchanged:true});
  await assert.rejects(kb.reindex({startup:true,wait:async()=>kb.stopReindex()}),/abort/i);
  assert.equal(kb.recoveryStatus(),'');
  // Manual and nightly refreshes still run at once.
  assert.deepEqual(await kb.reindex({wait:()=>assert.fail('no wait expected')}),{unchanged:true});
});

test('a rolled-back update records the new bot exit, not the old bot stop',t=>{
  if(process.platform==='win32')return t.skip('launchd only');
  const dir=fs.mkdtempSync(path.join(home,'exit-'));
  const log=path.join(dir,'bot.log');
  fs.writeFileSync(log,'2026-12-15T18:23:41.042Z Jarvis online as Jarvis#1; obeys 3 owner account(s)\n');
  const before=fs.statSync(log).size;
  fs.appendFileSync(log,[
    '2026-12-15T18:27:04.000Z Jarvis exiting: received SIGTERM',
    '2026-12-15T18:27:09.671Z Jarvis online as Jarvis#1; obeys 3 owner account(s)',
    '2026-12-15T18:27:30.000Z Jarvis exiting: uncaught exception (TypeError) token=abc;rm',
    'TypeError: boom',
    '2026-12-15T18:27:52.470Z Jarvis online as Jarvis#1; obeys 3 owner account(s)',
    '2026-12-15T18:28:00.000Z Jarvis exiting: received SIGTERM',''].join('\n'));
  const script=path.resolve(__dirname,'../../jarvis-update/hub-update.sh');
  const run=(printed,size)=>spawnSync('/bin/bash',['-c',`
    set -uo pipefail
    source "$1"
    launchctl() { printf '%b' "$PRINTED"; }
    bot_last_exit com.pondboys.jarvis-bot "$2" "$3"`,'fixture',script,log,String(size)],
  {encoding:'utf8',timeout:5000,env:{...process.env,PRINTED:printed}});
  const crashed=run('system/com.pondboys.jarvis-bot = {\n\tstate = not running\n\truns = 2\n\tlast exit code = 1\n\tsubsection = {\n\t\tlast exit code = 9\n\t}\n}\n',before);
  assert.equal(crashed.status,0,crashed.stderr);
  assert.equal(crashed.stdout.trim(),
    'Last bot exit: launchd reports exit code 1; the bot logged uncaught exception (TypeError) tokenabcrm.');
  const said=spawnSync('/bin/bash',['-c','set -uo pipefail; source "$1"; bot_exit_said "$2" "$3"','fixture',script,log,String(before)],{encoding:'utf8',timeout:5000});
  assert.equal(said.stdout.trim(),'uncaught exception (TypeError) tokenabcrm');
  const killed=run('\tlast exit code = (never exited)\n\tlast terminating signal = Killed: 9\n',fs.statSync(log).size);
  assert.equal(killed.stdout.trim(),
    'Last bot exit: launchd reports exit code (never exited), signal Killed: 9; the bot logged no reason (a system kill such as low memory leaves none).');
});

test('a bot restarted on request during the stay-up check gets a second check instead of a rollback',()=>{
  const script=fs.readFileSync(path.resolve(__dirname,'../../jarvis-update/hub-update.sh'),'utf8');
  const check=script.slice(script.indexOf('sleep 20; local p1'),script.indexOf('bad "the bot did not stay up'));
  assert.match(check,/bot_exit_said "\$BOTLOG" "\$LOGSIZE"\)" = "received SIGTERM"/);
  assert.match(check,/sleep 45; local p3; p3=\$\(bot_running\)/);
  assert.match(check,/if \[ -n "\$p3" \] && \[ "\$p3" = "\$p2" \]; then p1=\$p2; fi/);
  const setup=fs.readFileSync(path.resolve(__dirname,'../setup-brain.sh'),'utf8');
  assert.ok(setup.indexOf('com.pondboys.hub-update')<setup.indexOf('launchctl kickstart -k'),'setup refuses during an update before it restarts Jarvis');
});
