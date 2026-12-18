'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {status} = require('../retro-checks');

test('Retro helper diagnoses missing setup and selects the requested engine without downloads', t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'retro-fixture-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const repo=path.join(home,'projects','retro-game-platform');
  const runner=path.join(home,'bin','retro-test');
  fs.mkdirSync(path.dirname(runner),{recursive:true});
  fs.mkdirSync(repo,{recursive:true});
  fs.copyFileSync(path.resolve(__dirname,'../../jarvis-retro/retro-test'),runner);
  fs.chmodSync(runner,0o755);
  fs.writeFileSync(path.join(repo,'package.json'),'{"name":"rewind-arcade-prototype"}');
  const bash=process.platform==='win32'?path.join(process.env.ProgramFiles,'Git/bin/bash.exe'):'/bin/bash';
  const run=mode=>spawnSync(bash,['-c','export HOME="$PWD"; cd projects/retro-game-platform && bash "$HOME/bin/retro-test" "$1"','test',mode],
    {cwd:home,encoding:'utf8',timeout:15000});
  assert.match(status(home),/Playwright missing/);
  assert.match(run('browser').stderr,/main clone dependencies missing/);
  assert.equal(fs.existsSync(path.join(repo,'node_modules')),false);
  const cli=path.join(repo,'node_modules','@playwright','test','cli.js');
  fs.mkdirSync(path.dirname(cli),{recursive:true});
  fs.writeFileSync(cli,"console.log(process.env.REWIND_FIREFOX,process.argv.slice(2).join(' '))");
  assert.match(status(home),/Playwright available/);
  const config=path.join(repo,'playwright.config.js');
  fs.writeFileSync(config,'  reuseExistingServer: true,');
  for(const mode of ['firefox','browser']){
    const result=run(mode);
    assert.equal(result.status,2);
    assert.match(result.stderr,/browser isolation missing/);
    assert.equal(result.stdout,'');
  }
  fs.writeFileSync(config,'  reuseExistingServer: false,');
  const firefox=run('firefox');
  assert.equal(firefox.status,0,firefox.stderr);
  assert.match(firefox.stdout,/1 test --project=firefox/);
  assert.match(run('browser').stdout,/--project=webkit/);
  fs.writeFileSync(cli,'process.exit(7)');
  assert.equal(run('firefox').status,7);
});

test('browser contention does not lead to source repairs or reusing another checkout',()=>{
  const d=require('../check-diagnostics');
  for(const line of ['http://127.0.0.1:15173 is already used','Port 15173 is already in use','listen EADDRINUSE']){
    const reason=d.classify(line);
    assert.equal(reason,'port in use');
    const results=[{key:'browser',status:'failed',reason}];
    assert.equal(d.canRepair(results),false);
    assert.match(d.advice(results),/Never reuse/);
  }
  assert.equal(d.classify('retro-test: browser isolation missing'),'browser isolation missing');
});
