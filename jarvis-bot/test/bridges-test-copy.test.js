'use strict';
require('./isolate-home');
// Owner, Dec 7: agents work in the Bridges TEST copy on Base44 through b44 only, pinned to that copy.
// Also: every module the bot loads is installed on Jarvis (a fixed install list once left three out).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const ID = '6b173faf3e5be8e2a6e3eca3';

test('b44 is pinned to the TEST copy and read-only while planning', () => {
  const { plan } = require('../b44.js');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'b44-'));
  fs.writeFileSync(path.join(cwd, 'edits.json'), '[]');
  assert.deepEqual(plan(['read', 'src/App.jsx'], { appId: ID, cwd }).args, ['sandbox', 'read', '--app-id', ID, 'src/App.jsx']);
  assert.match(plan(['ls'], { appId: '', cwd }).error, /not set up/);
  assert.match(plan(['read', 'x', '--app-id', 'f'.repeat(24)], { appId: ID, cwd }).error, /--app-id is not allowed/);
  assert.match(plan(['read', 'x', '--app-id=abc'], { appId: ID, cwd }).error, /not allowed/);
  assert.match(plan(['deploy'], { appId: ID, cwd }).error, /use one of/);
  assert.match(plan(['edit', 'src/a.jsx', '--edits-file', 'edits.json'], { appId: ID, cwd, readOnly: true }).error, /read-only/);
  for (const s of ['ls', 'read', 'grep']) assert.ok(!plan([s, 'x'], { appId: ID, cwd, readOnly: true }).error);
  const e = plan(['edit', 'src/a.jsx', '--edits-file', 'edits.json'], { appId: ID, cwd });
  assert.deepEqual(e.args, ['sandbox', 'edit', '--app-id', ID, 'src/a.jsx']); assert.equal(e.stdinFile, path.join(cwd, 'edits.json'));
  assert.match(plan(['edit', 'a', '--edits-file', '../../etc/passwd'], { appId: ID, cwd }).error, /inside the task folder/);
  assert.match(plan(['edit', 'a', '--edits-file', '/etc/passwd'], { appId: ID, cwd }).error, /inside the task folder/);
  assert.match(plan(['write', 'a', '--edits-file', 'edits.json'], { appId: ID, cwd }).error, /goes with b44 edit/);
});

test('agents get only b44 for the TEST copy; planning has no write tools', () => {
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-b44-'));
  delete require.cache[require.resolve('../tasks')];
  const tasks = require('../tasks');
  const m = tasks.machineFor('bridges-test', { BRIDGES_TEST_APP_ID: ID });
  assert.equal(m.base44, true); assert.equal(m.appId, ID);
  assert.equal(tasks.machineFor('bridges-app', {}), null, 'the live app repo is not Base44 work');
  const p = tasks.b44Args(false), d = tasks.b44Args(true);
  assert.ok(p.allow.some(a => /b44 read:\*\)$/.test(a)) && !p.allow.some(a => /b44 (edit|write|run):/.test(a)));
  assert.ok(p.deny.includes('Write') && p.deny.includes('Edit'));
  assert.ok(d.allow.some(a => /b44 edit:\*\)$/.test(a)) && d.allow.includes('Write'));
  for (const x of [p, d]) { assert.ok(!x.allow.some(a => /^Bash\((?!.*[\\/]b44 )/.test(a)), 'no other shell commands'); assert.ok(x.deny.some(a => /b44 checkpoint/.test(a)), 'Jarvis makes checkpoints, not the agent'); }
  assert.match(tasks.projectNote('bridges-test'), /TEST COPY/); assert.match(tasks.projectNote('bridges-test'), /local hosting/);
});

test('Bridges is never used for training', () => {
  delete require.cache[require.resolve('../training')];
  const tr = require('../training');
  for (const repo of ['bridges-app','bridges-test','bridges']) assert.equal(tr.mayLearn({repo}),false);
  assert.equal(tr.mayLearn({repo:'server-hub'}),true);
  assert.ok(tr.collect);
});

test('install.sh installs every module the bot loads, plus b44', () => {
  const dir = path.join(__dirname, '..');
  const install = fs.readFileSync(path.join(dir, 'install.sh'), 'utf8');
  assert.match(install, /install -m 644 "\$SRC"\/\*\.js /, 'all .js files are installed');
  assert.match(install, /install -m 755 "\$SRC\/b44" "\$APP\/"/);
  const b44 = fs.readFileSync(path.join(dir, 'b44'), 'utf8');
  assert.ok(b44.startsWith('#!/bin/bash\n') && !b44.includes('\r'), 'b44 has Unix line endings');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/require\('\.\/([\w.-]+)'\)/g)) {
      const name = m[1].endsWith('.js') || m[1].endsWith('.json') ? m[1] : m[1] + '.js';
      assert.ok(fs.existsSync(path.join(dir, name)), `${f} loads ./${m[1]}, which must exist next to it`);
    }
  }
});

test('Base44 refuses aliases, chained checks, and linked input',t=>{
  const {plan}=require('../b44.js');
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'pin-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const real=path.join(cwd,'original.txt');
  fs.writeFileSync(real,'example');
  fs.linkSync(real,path.join(cwd,'linked.txt'));
  for (const args of [['ls','-a123'],['ls','--appId=x'],['run','npm run build && echo x'],['write','file','--from-file','linked.txt']])
    assert.ok(plan(args,{cwd,appId:ID}).error);
});

test('PreToolUse rejects command chains, substitutions and external reads',()=>{
  const {permitted}=require('../b44-guard');
  const root=os.tmpdir(),bin='/opt/jarvis-bot/b44';
  const allowed=(command,mode='plan')=>permitted({cwd:root,tool_name:'Bash',tool_input:{command}},root,mode,bin);
  assert.equal(allowed(bin+' read src/App.jsx'),true);
  assert.equal(allowed(bin+' edit src/App.jsx --edits-file edits.json'),false);
  assert.equal(allowed(bin+' edit src/App.jsx --edits-file edits.json','build'),true);
  for(const suffix of ['; echo bad',' && echo bad',' | cat',' > file',' $(whoami)','\nls'])
    assert.equal(allowed(bin+' read x'+suffix,'build'),false);
  assert.equal(permitted({cwd:root,tool_name:'Read',tool_input:{file_path:'../outside.txt'}},root,'build',bin),false);
});
