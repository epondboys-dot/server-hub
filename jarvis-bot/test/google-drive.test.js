'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {verifiedDrive,command}=require('../google-drive');
const {scopesFor}=require('../gmail');
const row={id:'abc',version:'1',name:'Agenda',mimeType:'application/vnd.google-apps.document',ownedByMe:true,trashed:false,parents:['folder']};
test('OAuth requests optional read-only Drive and rejects the wrong Google identity',async()=>{
  assert.equal(scopesFor(false).length,2);
  assert.match(scopesFor(true)[2],/drive\.readonly$/);
  await assert.rejects(verifiedDrive('token','one',async()=>Response.json({user:{emailAddress:'two'}})),/Wrong/);
});
test('Drive checks account, ownership, folder and version before exporting a bounded excerpt',async()=>{
  const calls=[]; let current={...row};
  const request=async(url,opts)=>{
    const u=new URL(url); calls.push(u);
    assert.equal(opts.redirect,'error'); assert.equal(opts.method,undefined);
    if(u.pathname.endsWith('about')) return Response.json({user:{emailAddress:'owner'}});
    if(u.pathname.endsWith('export')) return new Response('x'.repeat(15000));
    if(u.pathname.endsWith('/abc')) return Response.json(current);
    return Response.json({files:[row,{...row,ownedByMe:false},{...row,parents:['other']}]});
  };
  const api=await verifiedDrive('tok','owner',request,'folder');
  assert.deepEqual(await api.search("o'neil"),[row]);
  assert.match(calls.at(-1).searchParams.get('q'),/in parents/);
  assert.equal((await api.excerpt(row)).length,12000);
  for(const changed of [{trashed:true},{parents:['other']},{version:'2'},{ownedByMe:false}]) {
    current={...row,...changed};
    await assert.rejects(api.excerpt(row));
    assert.ok(!calls.at(-1).pathname.endsWith('export'));
  }
});
test('Drive selections cannot cross account, owner, channel or expiration',async()=>{
  const opts={open:async()=>({search:async()=>[row],excerpt:async()=> 'source'}),answer:async()=> 'answer',now:10};
  const cfg={BRIDGES_DRIVE_FOLDER_ID:'folder'};
  await command('drive search agenda','a/home',cfg,opts);
  for(const [text,key] of [['bridges drive ask 1 why','a/home'],['drive ask 1 why','b/home'],['drive ask 1 why','a/dm']])
    assert.match(await command(text,key,cfg,opts),/Search this account/);
  assert.match(await command('drive ask 1 why','a/home',cfg,opts),/answer/);
  assert.match(await command('drive ask 1 why','a/home',cfg,{...opts,now:600010}),/Search this account/);
  assert.match(await command('bridges drive search agenda','a/home',{},opts),/Set BRIDGES/);
});

test('Dec 16 test pass: Office files, text and images in a Jarvis Brain folder show as links', () => {
  const {item}=require('../brain-drive');
  const f=(mimeType,name)=>({id:'x'+name,name,mimeType,webViewLink:'https://drive.google.com/file/d/abc/view',modifiedTime:'2026-12-16T12:00:00Z'});
  assert.equal(item(f('application/vnd.openxmlformats-officedocument.presentationml.presentation','Deck.pptx'),'personal','x3').group,'Presentations');
  assert.equal(item(f('application/vnd.openxmlformats-officedocument.wordprocessingml.document','Plan.docx'),'personal','x3').kind,'Word file');
  assert.equal(item(f('image/png','logo.png'),'personal','x3').group,'Images');
  assert.equal(item(f('application/zip','a.zip'),'personal','x3'),null);
});
