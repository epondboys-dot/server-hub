'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {handle,canonical}=require('../social-inbox');
const owner={author:'1'.repeat(18),owner:true,profile:'owner',channel:'hq',home:'hq'};
test('only direct post links survive and shared query parameters never reach storage',()=>{
  assert.equal(canonical('https://twitter.com/Example/status/42?s=9'),'https://x.com/example/status/42');
  assert.equal(canonical('https://instagram.com/reel/ABC-1/?igsh=1'),'https://www.instagram.com/reel/ABC-1/');
  assert.equal(canonical('https://www.tiktok.com/@Ex.ample/video/123#ref'),'https://www.tiktok.com/@ex.ample/video/123');
  for(const v of ['x.com.evil','x.com@evil','a@x.com','x.com:443','x.com/..','x.com/%2e','x.com/i','x.com/home','x.com\\evil'])
    assert.equal(canonical('https://'+v+'/example/status/1'),null);
  for(const v of ['http://x.com/example/status/1','https://t.co/abc','https://instagram.com/direct/t/123','https://x.com/i/status/123'])
    assert.equal(canonical(v),null);
});
test('owner storage is private, bounded and isolated from scoped channels and agents',()=>{
  const dir=path.join(os.homedir(),'social-test');
  const run=(cmd,patch={})=>handle(cmd,{...owner,...patch},dir);
  for(const change of [{owner:false},{profile:'x3-owner'},{profile:'bridges-founders'},{channel:'other'},{brain:true},{bot:true},{attachments:1}]){
    assert.equal(run('social profile x @example',change),null);
    assert.equal(run('social inbox',change),null);
  }
  assert.ok(!fs.existsSync(dir));
  for(const key of ['x','instagram','tiktok'])assert.match(run('social profile '+key+' @example'),/Saved profile/);
  assert.match(run('social',{dm:true,channel:'dm'}),/x\.com\/example/);
  assert.doesNotMatch(run('social',{author:'2'.repeat(18)}),/example/);
  run('social unlink x');
  assert.doesNotMatch(run('social'),/x\.com/);
  for(let n=1;n<=100;n++)assert.match(run('social save https://x.com/example/status/'+n+'?private'),/Link saved/);
  assert.match(run('social save https://x.com/example/status/101'),/full/);
  assert.match(run('social save https://twitter.com/example/status/1'),/Already/);
  assert.match(run('social inbox 10'),/status\/1>/);
  const file=path.join(dir,owner.author+'.json');
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private/);
  fs.writeFileSync(file,JSON.stringify({profiles:{},links:['@everyone']}));
  assert.match(run('social inbox'),/unavailable/);
  assert.match(run('social save https://x.com/example/status/123'),/unavailable/);
  assert.match(fs.readFileSync(file,'utf8'),/everyone/);
});
