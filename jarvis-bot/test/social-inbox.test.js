'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {handle,canonical}=require('../social-inbox');
const owner={author:'1'.repeat(18),owner:true,profile:'owner',channel:'hq',home:'hq'};
test('private tag times survive duplicate saves and change when retagged',()=>{
  const dir=path.join(os.homedir(),'tag-times'),url='https://x.com/example/status/113';
  const run=symbol=>handle('social save '+symbol+' '+url,owner,dir);
  run('SPY');
  const file=path.join(dir,owner.author+'.json'),data=JSON.parse(fs.readFileSync(file));
  assert.ok(data.tagged[url]>0);
  data.tagged[url]=1;
  fs.writeFileSync(file,JSON.stringify(data));
  run('SPY');
  assert.equal(JSON.parse(fs.readFileSync(file)).tagged[url],1);
  run('AAPL');
  assert.ok(JSON.parse(fs.readFileSync(file)).tagged[url]>1);
});
test('first window after tagging counts once, never skips a gap, and rejects mismatched evidence',()=>{
  const {followup}=require('../social-inbox');
  const now=Date.now(),minute=60000,t=now-90*minute;
  const f={symbol:'AAPL',windows:{graded:2,pending:1,skipped:1,missingStart:1,missingEnd:0,invalid:0,
    matched:{news:0,discussion:0,filings:0}},timeline:[[t,'skipped'],[t+minute,'missingStart'],
      [t+22*minute,'up'],[t+42*minute,'down'],[now-minute,'pending']]};
  const desk={mode:'paper',stopped:false,reader:'webull',stockSource:'webull',research:{feeds:[f]}};
  const j={running:true,hardOff:false,desk};
  const run=()=>followup(j,'AAPL',[t-minute,t,t+1,t+minute,t+22*minute,now-2*minute,undefined,now-40*minute],now);
  assert.match(run(),/1 up \/ 1 down \/ 0 flat · 1 pending · 2 unavailable · 1 shared · 2 unmatched/);
  j.hardOff=true;assert.equal(run(),'');j.hardOff=false;
  f.windows.graded++;assert.equal(run(),'');f.windows.graded--;
  f.timeline[3][0]=t+23*minute;assert.equal(run(),'');
  f.timeline[3]=[t+42*minute,'private'];assert.equal(run(),'');
});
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

test('research uses only a fixed read for saved symbols, never post URLs or owner details', async()=>{
  const dir=path.join(os.homedir(),'research');
  fs.mkdirSync(dir);
  const file=path.join(dir,owner.author+'.json'),url='https://x.com/example/status/42';
  fs.writeFileSync(file,JSON.stringify({profiles:{},links:[url]}));
  let calls=0;
  const f={lastAt:Date.now()-21*60000,depth:'recent',bars:'private',halt:'match'};
  const desk={mode:'paper',reader:'webull',stockSource:'webull',research:{feeds:[{symbol:'AAPL',evidence:f}]}};
  const read=async(...args)=>{
    calls++;
    assert.deepEqual(args,[]);
    return {ok:true,out:JSON.stringify({running:true,desk})};
  };
  const run=(cmd,patch={})=>handle(cmd,{...owner,...patch},dir,read);
  assert.match(run('social research'),/1 untagged/);
  assert.match(run('social save $aapl '+url+'?private'),/Existing link tagged AAPL/);
  assert.match(run('social save AAPL https://instagram.com/p/abc-12/'),/Link saved/);
  assert.match(run('social save SPY https://www.tiktok.com/@test/video/44'),/Link saved/);
  assert.match(run('social research'),/AAPL 2.*SPY 1/);
  assert.match(run('social research MSFT'),/No saved/);
  assert.match(run('social research XYZ'),/Supported/);
  for(const change of [{owner:false},{profile:'bridges-founders'},{channel:'other'},{brain:true},{bot:true},{attachments:1}])
    assert.equal(await run('social research AAPL',change),null);
  assert.equal(calls,0);
  const r=await run('social research AAPL');
  assert.match(r,/x 1.*instagram 1/);
  assert.match(r,/stale.*depth recent.*bars unknown.*halt check match/);
  assert.doesNotMatch(r,/private|tiktok/);
  assert.equal(calls,1);
  desk.research.feeds[0].windows={pending:1,graded:12,skipped:2,missingStart:1,missingEnd:3,invalid:0,
    matched:{news:2,discussion:4,filings:0},extra:'private'};
  const summary=await run('social research AAPL');
  assert.match(summary,/12 measured · 1 pending · 4 missing/);
  assert.match(summary,/news 2, Hacker News 4, Apple SEC 0/);
  assert.match(summary,/independent of saved links/);
  assert.doesNotMatch(summary,/private/);
  assert.equal(calls,2);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private|depth|halt/);
  f.lastAt=Date.now()+60000;
  assert.match(await run('social research AAPL'),/No usable/);
  desk.mode='live';
  assert.match(await run('social research AAPL'),/unavailable/);
  assert.match(await handle('social research AAPL',owner,dir,async()=>{throw Error('private');}),/Paper evidence unavailable/);
  const data=JSON.parse(fs.readFileSync(file));
  data.tags[url]='@everyone';
  fs.writeFileSync(file,JSON.stringify(data));
  assert.match(await run('social research AAPL'),/inbox unavailable/);
});
