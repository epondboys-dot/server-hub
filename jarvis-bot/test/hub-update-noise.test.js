'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
test('updater drops only the harmless keychain line and keeps exit codes and real errors',()=>{
  const src=fs.readFileSync(path.join(__dirname,'..','..','jarvis-update','hub-update.sh'),'utf8');
  const def=/^as_j\(\) \{.*\}$/m.exec(src)[0].replace('sudo -u "$J" -H bash -lc','bash -c');
  const r=spawnSync('bash',['-c',def+'\nas_j \'echo out; echo "fatal: failed to store: -61" >&2; echo "fatal: real problem" >&2; exit 3\'; s=$?; sleep 0.2; exit $s'],{encoding:'utf8'});
  assert.equal(r.status,3);
  assert.equal(r.stdout,'out\n');
  assert.equal(r.stderr,'fatal: real problem\n');
});
