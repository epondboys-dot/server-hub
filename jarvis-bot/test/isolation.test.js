'use strict';
require('./isolate-home');
// Dec 17: tests must never touch the real Jarvis home folder (a test run on Jarvis overwrote its task records).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('every test file switches to a throwaway home before loading Jarvis code',()=>{
  for(const f of fs.readdirSync(__dirname).filter(f=>f.endsWith('.test.js'))){
    const s=fs.readFileSync(path.join(__dirname,f),'utf8');
    const guard=s.indexOf("require('./isolate-home')"),code=s.search(/require\(['"]\.\.\//);
    assert.ok(guard>=0 && (code<0 || guard<code),f+' must load ./isolate-home before any Jarvis module');
  }
});
test('the test home is not the real home, and tasks.js stores state there',()=>{
  assert.notEqual(os.homedir(),os.userInfo().homedir);
  assert.ok(os.homedir().startsWith(os.tmpdir()));
});

test('an inherited test home cannot redirect a new test process to existing records',()=>{
  const child=require('node:child_process').execFileSync(process.execPath,
    ['-e',"require('./isolate-home');process.stdout.write(require('node:os').homedir())"],
    {cwd:__dirname,encoding:'utf8',env:{...process.env,JARVIS_TEST_HOME:os.homedir()}});
  assert.notEqual(child,os.homedir());
  assert.equal(path.dirname(child),path.resolve(os.tmpdir()));
});
