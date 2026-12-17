'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resultPoller, updateStatus } = require('../discord-work');
// Git Bash starts multiple Windows processes per scenario. Keep the live updater
// and native shell limits independent of this test harness.
const fixtureTimeout = ms => process.platform === 'win32' ? 4 * ms : ms;

test('X3 restarts only after sync, packages, nonempty passing tests and revision check',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'x3-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const script=path.resolve(__dirname,'../../jarvis-update/hub-update.sh').replaceAll('\\','/');
  const bash=process.platform==='win32'?path.join(process.env.ProgramFiles,'Git/bin/bash.exe'):'/bin/bash';
  const run=spawnSync(bash,['-c',`
    set -uo pipefail
    source "$1"
    tap() { printf '# tests %s\n# pass %s\n# fail %s\n# cancelled %s\n# skipped %s\n# todo %s\n' "$@"; }
    [ "$(tap 6 3 0 0 2 1 | hub_test_passes)" = 3 ] || exit 7
    for counts in "0 0 0 0 0 0" "2 0 0 0 1 1" "4 3 0 0 0 0" "4 3 1 0 0 0" "4 3 0 1 0 0"; do
      if tap $counts | hub_test_passes; then exit 8; fi
    done
    if echo '# pass 1' | hub_test_passes; then exit 9; fi
    if { tap 2 2 0 0 0 0; tap 2 2 0 0 0 0; } | hub_test_passes; then exit 10; fi
    JH=. OUTD=. J=fixture
    chown() { return 0; }
    mktemp() { mkdir candidate && echo candidate; }
    mkdir -p projects/x3-discord-admin-ai
    touch projects/x3-discord-admin-ai/requirements.txt
    bad() { echo "$*"; }
    note() { echo "$*"; }
    g() { echo 0123456789012345678901234567890123456789; }
    sleep() { :; }
    launchctl() {
      if [ "$1" = kickstart ]; then
        if [ -e restarted ]; then touch recovered; fi
        touch restarted; return
      fi
      echo 'state = running'
      if [ ! -e restarted ]; then echo 'pid = 11'
      elif [ -e recovered ]; then echo 'pid = 44'
      elif [ "$mode" = crash ]; then echo 'state = stopped'
      elif [ "$mode" = loop ] && [ -f sampled ]; then echo 'pid = 33'
      else touch sampled; echo 'pid = 22'; fi
    }
    as_j() {
      case "$1" in
        *'cp -Rp'*) [ "$mode" != backup ] ;;
        *'reset --keep'*) touch restored ;;
        *'merge --ff-only'*) touch activation; [ "$mode" != activation ] ;;
        *pip*) [ "$mode" != packages ] ;;
        *fetch*) [ "$mode" != sync ] ;;
        *unittest*)
          echo private
          if [ "$mode" = empty ]; then echo "Ran 0 tests in 0s"; return; fi
          echo "Ran 2 tests in 1s"
          if [ "$mode" = skipped ]; then echo "OK (skipped=2)"; return; fi
          if [ "$mode" = expected ]; then echo "OK (expected failures=2)"; return; fi
          if [ "$mode" = mixed ]; then echo "OK (skipped=1, expected failures=1)"; return; fi
          if [ "$mode" = missing ]; then return 0; fi
          if [ "$mode" = ambiguous ]; then echo "OK"; echo "Ran 3 tests in 1s"; fi
          if [ "$mode" = invalid ]; then echo "OK (errors=1)"; return; fi
          echo "OK (expected failures=1)"
          [ "$mode" != failed ] ;;
        *diff*) [ "$mode" != changed ] ;;
        *) return 1 ;;
      esac
    }
    for mode in expected mixed missing ambiguous invalid; do
      if run_x3_tests . python .; then exit 6; fi
    done
    for mode in sync packages failed empty skipped changed backup; do
      if update_x3 || [ -e restarted ] || [ -e x3-version ] || [ -e activation ] || [ -e candidate ]; then exit 2; fi
    done
    mode=activation
    if update_x3 || [ -e restarted ] || [ -e x3-version ] || [ ! -e activation ] || [ ! -e restored ]; then exit 3; fi
    for mode in crash loop; do
      if update_x3 || [ -e x3-version ] || [ ! -e recovered ] || [ -e candidate ]; then exit 4; fi
      mv recovered "recovered-$mode"
      mv restarted "restarted-$mode"
    done
    mode=ok
    update_x3 && test -f restarted && test -s x3-version
  `,'fixture',script],{cwd:dir,encoding:'utf8',timeout:fixtureTimeout(15000)});
  if(run.error)throw run.error;
  assert.equal(run.status,0,run.stderr+run.stdout);
  assert.match(run.stdout,/1 passed of 2, 0 skipped, 1 expected failures/);
  assert.doesNotMatch(run.stdout,/private/);
});

test('X3 rollback restores real Git and environment files and refuses concurrent changes',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'x3-restore-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const script=path.resolve(__dirname,'../../jarvis-update/hub-update.sh').replaceAll('\\','/');
  const bash=process.platform==='win32'?path.join(process.env.ProgramFiles,'Git/bin/bash.exe'):'/bin/bash';
  const run=spawnSync(bash,['-c',`
    set -euo pipefail
    source "$1"
    as_j() { bash -c "$1"; }
    bad() { echo "$*"; }
    note() { echo "$*"; }
    git init -q -b main
    git config user.email test@example.invalid
    git config user.name Fixture
    echo .venv/ > .gitignore
    echo backup/ >> .gitignore
    echo old > app
    git add . && git commit -qm previous
    old=$(git rev-parse HEAD)
    echo new > app
    git commit -qam candidate
    new=$(git rev-parse HEAD)
    mkdir -p .venv/bin backup/previous/bin
    echo new > .venv/version
    echo old > backup/previous/version
    echo '#!/bin/sh' > backup/previous/bin/python
    chmod +x backup/previous/bin/python
    echo local > app
    if restore_x3 . "$new" "$old" "$PWD/backup" no; then exit 1; fi
    test "$(cat app)" = local && test "$(cat .venv/version)" = new || exit 2
    git restore app
    restore_x3 . "$new" "$old" "$PWD/backup" no
    test "$(cat app)" = old
    test "$(cat .venv/version)" = old
    test "$(git rev-parse HEAD)" = "$old"
  `,'fixture',script],{cwd:dir,encoding:'utf8',timeout:fixtureTimeout(15000)});
  if(run.error)throw run.error;
  assert.equal(run.status,0,run.stderr+run.stdout);
});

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
    ].join('\n'), 'fixture', script], { cwd: dir, encoding: 'utf8', timeout: fixtureTimeout(5000) });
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
