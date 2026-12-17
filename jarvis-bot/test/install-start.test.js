'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// Dec 16: the 18:19 update rolled back on "Bootstrap failed: 5: Input/output error" because the installer started the
// bot again right after stopping it, with no wait and no retry.
test('the installer starts every launchd job with wait-and-retry, never a bare bootstrap', () => {
  const sh = fs.readFileSync(path.join(__dirname, '..', 'install.sh'), 'utf8');
  const fn = /restart_job\(\) \{[\s\S]*?\n\}/.exec(sh)?.[0] || '';
  assert.match(fn, /launchctl print/, 'waits for the old copy to go');
  assert.match(fn, /for i in 1 2 3; do launchctl bootstrap/, 'tries three times');
  assert.match(fn, /kickstart -k/, 'falls back to kickstart');
  const outside = sh.replace(fn, '');
  assert.doesNotMatch(outside, /^\s*launchctl bootstrap\b/m, 'no bare bootstrap outside restart_job');
  assert.match(sh.split('say "5. Start"')[1] || '', /restart_job "\$LABEL" "\$PLIST"/);
});

test('the updater waits for the bot to stop before starting it again', () => {
  const sh = fs.readFileSync(path.join(__dirname, '..', '..', 'jarvis-update', 'hub-update.sh'), 'utf8');
  const fn = /restart_bot\(\) \{[\s\S]*?\n\}/.exec(sh)?.[0] || '';
  assert.match(fn, /launchctl print "system\/\$LABEL"/);
  assert.match(fn, /for i in 1 2 3; do launchctl bootstrap/);
});
