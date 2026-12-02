'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resultPoller, updateStatus } = require('../discord-work');

test('Discord can read active, interrupted and completed shell updater results', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-step-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = path.join(dir, 'result'), progress = path.join(dir, 'update-progress.txt');
  const script = path.resolve(__dirname, '../../jarvis-update/hub-update.sh').replaceAll('\\', '/');
  const bash = process.platform === 'win32' ? path.join(process.env.ProgramFiles, 'Git/bin/bash.exe') : '/bin/bash';
  const shell = (code, status = 0) => {
    const child = spawnSync(bash, ['-c', [
      'set -eu', 'source "$1"', 'PROGRESS=update-progress.txt', 'RESULT=result',
      'started=1000', 'run_id=1000000001', 'report=("Hub already current.")', 'ok=1', code,
    ].join('\n'), 'fixture', script], { cwd: dir, encoding: 'utf8', timeout: 5000 });
    if (child.error) throw child.error;
    assert.equal(child.status, status, child.stderr);
  };
  const show = () => updateStatus(dir, result, 1000 * (1000 + 46 * 60));
  assert.match(show(), /No update result/);
  fs.mkdirSync(path.join(dir, 'queue'));
  fs.writeFileSync(path.join(dir, 'queue/request'), 'hub');
  fs.writeFileSync(result, 'id 999\nok 1\nOld successful run\n');
  shell('stage tools');
  assert.match(show(), /Queued requests: 1/);
  assert.match(show(), /step \*\*tools\*\*.*46 min/);
  assert.match(show(), /watchdog limit/);
  assert.match(show(), /Last recorded result:\nOld successful run/);
  shell('stage tools\ntrap interrupted TERM\nkill -TERM "$$"', 143);
  assert.equal(fs.existsSync(progress), false);
  assert.doesNotMatch(show(), /Old successful run|unfinished/);
  const posted = [];
  const poll = resultPoller(result, path.join(dir, 'seen'), async (ok, body) => posted.push({ ok, body }));
  await poll();
  assert.equal(posted[0].ok, false);
  assert.match(posted[0].body, /Hub already current\.[\s\S]*stop signal during tools/);
  shell('run_id=1000000002\nstage hub\npublish_result');
  await poll();
  assert.equal(posted[1].ok, true);
  assert.doesNotMatch(show(), /stop signal|unfinished/);
  fs.writeFileSync(progress, 'id 1000000002\nstarted 1000\nstep hub\n');
  assert.doesNotMatch(show(), /unfinished/);
});
