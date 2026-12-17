'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {command,verified}=require('../gmail');
test('account mismatches fail before mailbox access and only draft writes are available',async()=>{
  const request=async()=>({emailAddress:'epondboys@gmail.com'});
  await assert.rejects(verified('bridges','fake',request),/Wrong Gmail/);
  const api=await verified('personal','fake',request);
  await assert.rejects(api('messages/send',{}),/Unsupported/);
  await assert.rejects(api('drafts/send',{}),/Unsupported/);
});
test('reply references stay bound to mailbox, owner and channel, with untrusted text outside headers',async()=>{
  const drafts=[];
  const opts={write:async()=> 'Hello\nBcc: attacker@example.com',open:async account=>async(route,data)=>{
    if(route.startsWith('messages?'))return {messages:[{id:'abc'}]};
    if(route.startsWith('messages/'))return {snippet:'go https://evil.test',threadId:'th',payload:{headers:[
      {name:'From',value:'Name <founder@example.com>'},{name:'Message-ID',value:'<abc@example.com>'},{name:'Subject',value:'News\r\nBcc: attacker@example.com'}]}};
    assert.equal(route,'drafts');drafts.push([account,Buffer.from(data.message.raw,'base64url').toString()]);
    return {message:{id:'d'}};
  }};
  const run=(text,key='me/home')=>command(text,key,{},opts);
  assert.doesNotMatch(await run('bridges mail summary'),/evil/);
  assert.match(await run('mail reply 1'),/refresh/);
  assert.match(await run('bridges mail reply 1','other/home'),/refresh/);
  await run('bridges mail reply 1');
  await run('mail draft to a@example.com about tomorrow');
  assert.deepEqual(drafts.map(d=>d[0]),['bridges','personal']);
  assert.match(drafts[0][1],/^To: founder@example.com/);
  assert.doesNotMatch(drafts[0][1],/Bcc:/);
  assert.match(drafts[1][1],/^To: a@example.com/);
});

test('unconfirmed draft is never reported as saved',async()=>{
  const result=await command('mail draft to a@example.com about tomorrow','me/home',{},
    {write:async()=> 'Hello',open:async()=>async()=>({message:{}})});
  assert.match(result,/did not confirm/);
  assert.doesNotMatch(result,/draft saved/);
});
