'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {post}=require('../local-chat');
const body={model:'local:1',messages:[{role:'user',content:'private'}]};
test('chat verifies local weights before sending messages and rejects nonlocal endpoints',async()=>{
  await assert.rejects(post({OLLAMA_URL:'http://example.org'},body,1000,assert.fail),/local model/);
  await assert.rejects(post({},{...body,model:'x:cloud'},1000,assert.fail),/local model/);
  for(const manifest of [{},{remote_model:'remote'},{remote_host:'remote'}]){
    const calls=[];
    await assert.rejects(post({},body,1000,async(url,options)=>{
      calls.push(url);
      assert.equal(options.redirect,'error');
      assert.deepEqual(JSON.parse(options.body),{model:body.model});
      return Response.json(Object.keys(manifest).length?{...manifest,details:{family:'test'}}:manifest);
    }),/local weights/);
    assert.deepEqual(calls,['http://127.0.0.1:11434/api/show']);
  }
});
test('a tag changing between calls is rechecked before a retry',async()=>{
  let calls=0;
  const request=async(url,options)=>{
    calls++;
    assert.equal(options.redirect,'error');
    if(url.endsWith('/show'))return Response.json({details:{family:'fixture'},remote_model:calls>2?'remote':''});
    assert.deepEqual(JSON.parse(options.body),body);
    return new Response('',{status:500});
  };
  assert.equal((await post({},body,1000,request)).status,500);
  await assert.rejects(post({},body,1000,request),/local weights/);
  assert.equal(calls,3);
});
