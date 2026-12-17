'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ask } = require('../local-agent');
const installed=()=>Response.json({details:{family:'fixture'}});

test('remote-backed aliases cannot receive a question or checklist',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async(url,opts)=>{
    calls.push([url,JSON.parse(opts.body)]);
    return Response.json({details:{family:'test'},remote_host:'external'});
  });
  const cfg={OLLAMA_AGENT_MODEL:'my-model:35b'};
  await assert.rejects(ask(cfg,{root:__dirname,question:'private'}),/installed local/);
  await assert.rejects(require('../local-agent').draftChecklist(cfg,'private','job','private'),/installed local/);
  assert.deepEqual(calls,Array(2).fill(['http://127.0.0.1:11434/api/show',{model:'my-model:35b'}]));
});

test('a current cited line is sufficient, changed or removed sources are rejected',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'verify-line-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const file=path.join(root,'README.md');
  let mode,rounds;
  t.mock.method(global,'fetch',async url=>{
    if(url.endsWith('/api/show'))return installed();
    const message=++rounds===1?{tool_calls:[{function:{name:'read_file',arguments:{path:'README.md'}}}]}:
      {content:'The project exports PNG previews.\nSOURCE: README.md:1\nCONFIDENCE: high'};
    if(rounds===2 && mode==='change')fs.writeFileSync(file,'Now PDF.');
    if(rounds===2 && mode==='delete')fs.unlinkSync(file);
    return {ok:true,json:async()=>({message})};
  });
  for(mode of ['stable','change','delete']){
    rounds=0;fs.writeFileSync(file,'PNG preview\r\nMore text.');
    const r=await ask({},{root,project:'example',question:'Format?'});
    assert.equal(r.confident,mode==='stable');
    assert.equal(r.reason,mode==='stable'?'cited':'source changed');
    assert.equal(rounds,mode==='stable'?2:3);
  }
});

test('identical repeated calls stop early and unsafe endpoints never receive a request',async t=>{
  let calls=0;
  const args={root:__dirname,project:'test',question:'loop'};
  t.mock.method(global,'fetch',async url=>{
    if(url.endsWith('/api/show'))return installed();
    calls++;
    return {ok:true,json:async()=>({message:{tool_calls:[{function:{name:'list_files',arguments:{path:'.'}}}]}})};
  });
  for(const cfg of [{OLLAMA_URL:'https://example.invalid'},{OLLAMA_AGENT_MODEL:'remote:cloud'}])
    await assert.rejects(ask(cfg,args),/loopback/);
  assert.equal(calls,0);
  const result=await ask({},args);
  assert.equal(result.reason,'repeated tools');
  assert.equal(calls,3);
});

for (const [label, hasMatch, source, confident] of [
  ['matching project evidence supports a cited local answer', true, 'README.md:1', true],
  ['empty searches and failed reads cannot support a high-confidence answer', false, 'README.md:1', false],
  ['a citation to an unseen line makes the local answer uncertain', true, 'README.md:4', false],
  ['a confident answer must cite a source', true, '', false],
]) {
  test(label, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-research-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'README.md'), 'Previews are exported as PNG.');
    const calls = [
      { function: { name: 'search', arguments: { pattern: hasMatch ? 'Previews' : 'absent' } } },
      { function: { name: 'read_file', arguments: { path: hasMatch ? 'README.md' : 'missing.md' } } },
    ];
    let rounds = 0;
    t.mock.method(global, 'fetch', async url => {
      if(url.endsWith('/api/show'))return installed();
      const message = ++rounds === 1 ? { tool_calls: calls } : { content: 'The project exports preview images in the PNG format.' + (source ? '\nSOURCE: ' + source : '') + '\nCONFIDENCE: high' };
      return { ok: true, json: async () => ({ message }) };
    });
    const result = await ask({}, { root, project: 'example', question: 'What format are previews?' });
    assert.equal(result.confident, confident);
    if (confident) assert.match(result.text, /Source: README\.md:1/);
  });
}
