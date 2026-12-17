'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {restartIntent,RESTART_CHOICES}=require('../reload');
test('restart words never reach the router: Jarvis restarts with reload, a bare restart lists both',()=>{
  for(const c of ['restart jarvis','Restart yourself','restart the bot','reboot jarvis','jarvis restart','restart Jarvis.'])assert.equal(restartIntent(c),'jarvis',c);
  for(const c of ['restart','restart?','please restart'])assert.equal(restartIntent(c),'ask',c);
  for(const c of ['restart desk','restart the desk','restart pc','restart voice','jarvis','do not restart'])assert.equal(restartIntent(c),null,c);
  assert.match(RESTART_CHOICES,/`reload`.*`restart desk`/);
});
