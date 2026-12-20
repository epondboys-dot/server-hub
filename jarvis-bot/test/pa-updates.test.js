'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {controller}=require('../pa-updates');
function setup(){
  let time=0;
  const verification=require('../pa-verification').create(require('node:fs').mkdtempSync(require('node:path').join(require('node:os').homedir(),'verify-')),()=>time);
  const run=controller(()=>time),calls=[];
  const report={rebootPending:false,apps:[{id:'7zip.7zip',source:'winget',version:'1.0',available:'2.0'}],
    wu:[{kb:'1234567',eligible:true,rev:2,uid:'11223344-abcd-abcd-1234-112233445566'}]};
  const send=(text,opts={})=>run(text,{verification,user:'owner',owner:true,channel:'hq',busy:()=>false,
    exclusive:(_,__,fn)=>fn(),reply:m=>m,worker:async(op,ms,input)=>{
      if(op==='updates')return '@@updates '+JSON.stringify(report);
      assert.equal(op,'installupdate');
      calls.push(JSON.parse(input));
      return '@@install restart';
    },...opts});
  return {send,calls,report,verification,expire:()=>time+=300000};
}
test('PA install binds a one-use confirmation to account, channel, release, preview and expiry',async()=>{
  const {send,calls,expire}=setup();
  const preview=async()=>(await send('install pa update 7zip.7zip')).split(String.fromCharCode(96))[1];
  const old=await preview(),code=await preview();
  await send(old);
  for(const opts of [{owner:false},{user:'else'},{channel:'else'},{busy:()=>true}])await send(code,opts);
  await send(code.replace('7zip.7zip','VideoLAN.VLC'));
  await send(code+' update');
  assert.equal(calls.length,0);
  assert.match(await send(code),/restart needed/);
  await send(code);
  const next=await preview();
  expire();await send(next);
  assert.deepEqual(calls,[{id:'7zip.7zip',from:'1.0',to:'2.0'}]);
});
test('PA Windows preview excludes ambiguous and ineligible patches and pins the update identity',async()=>{
  const {send,report,calls}=setup();
  const preview=()=>send('install pa update KB1234567');
  report.rebootPending=true;
  assert.match(await preview(),/restart first/);
  report.rebootPending=false;
  report.wu.push(report.wu[0]);
  assert.match(await preview(),/No single/);
  report.wu.pop();
  report.wu[0].eligible=false;
  assert.match(await preview(),/No single/);
  report.wu[0].eligible=true;
  await send((await preview()).split(String.fromCharCode(96))[1]);
  assert.deepEqual(calls,[{id:'KB1234567',uid:report.wu[0].uid,rev:2}]);
});

test('an unchanged PA app is reported once without retrying or claiming success',async()=>{
  const {send}=setup();
  const code=(await send('install pa update 7zip.7zip')).split(String.fromCharCode(96))[1];
  let attempts=0;
  const opts={worker:async()=>{attempts++;return '@@install unchanged';}};
  assert.match(await send(code,opts),/previous version still detected/);
  await send(code,opts);
  assert.equal(attempts,1);
});

test('uncertain PA installs survive disconnects and block duplicate dispatch until checked',async()=>{
  const {send,verification,expire}=setup();
  const preview=async()=>(await send('install pa update 7zip.7zip')).split(String.fromCharCode(96))[1];
  let count=0;
  const opts={worker:async()=>{count++;throw Error('private');}};
  assert.match(await send(await preview(),opts),/outcome unknown/);
  assert.match(await send(await preview(),opts),/Already verifying/);
  assert.equal(count,1);
  expire();
  const messages=[];
  await verification.tick({busy:()=>false,worker:async(op,ms,input)=>{
    assert.equal(op,'verifyupdate');
    assert.equal(JSON.parse(input).to,'2.0');
    return '@@verified {"result":"installed","restart":true}';
  },post:text=>messages.push(text)});
  assert.match(messages[0],/installation verified.*requests a restart/);
});

test('failed persistence prevents installs and blocked requests release their follow-up',async()=>{
  const {send,calls}=setup();
  const preview=async()=>(await send('install pa update 7zip.7zip')).split(String.fromCharCode(96))[1];
  assert.match(await send(await preview(),{verification:{begin(){throw Error('private');}}}),/No install requested/);
  assert.equal(calls.length,0);
  assert.match(await send(await preview(),{worker:async()=>'@@install blocked'}),/blocked before install/);
  assert.match(await send(await preview()),/restart needed/);
});
test('PA update preview explains missing restart evidence and never installs',async()=>{
  const {send,report,calls}=setup();
  report.rebootPending=null;
  assert.match(await send('install pa update 7zip.7zip'),/restart status is unknown.*Nothing installed/);
  assert.equal(calls.length,0);
});
