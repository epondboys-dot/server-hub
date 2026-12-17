'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const home = fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-voice-test-'));
process.env.HOME = process.env.USERPROFILE = home;
const voice = require('../voice-notes');
const tasks = require('../tasks');
test('main learning, voice, spelling, practice and comparisons agree on protected project aliases',()=>{
  const training=require('../training'),bench=require('../model-bakeoff'),feedback=require('../feedback');
  const aliases=Object.entries(tasks._test.PROJECTS).filter(([,repo])=>/^(bridges|x3)/.test(repo)).map(([name])=>name);
  for(const text of [...aliases,'X three','ex-three','X‑3','X\u200b3','ＢＴＢ','B T B','gym_status','BridgeMetric review']){
    assert.throws(()=>voice.safeTranscript(text),/ineligible/,text);
    assert.equal(training.mayLearn({text}),false,text);
    assert.equal(require('../spelling').record('check now',text),false,text);
    assert.equal(feedback.candidates([{text,route:{intent:'look',project:'hub'}}],'local',()=>false).size,0,text);
    assert.equal(bench.eligible({meta:{key:'T1'},messages:[{role:'system',content:'test'},
      {role:'user',content:'check now'},{role:'assistant',content:text}]}),false,text);
  }
  for(const text of ['SixES game','matrix3d','gymnastics','exercise three','check Retro']){
    assert.equal(training.mayLearn({text}),true,text);
    assert.equal(voice.safeTranscript(text),text);
  }
});
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));

test('spoken project exclusions and replacement at the preview deadline',t=>{
  for(const phrase of ['X three staff','ex-three schedule','X 3 notes','x3 roster','Bridges inbox'])
    assert.throws(()=>voice.safeTranscript(phrase),/ineligible/);
  t.mock.timers.enable({apis:['Date','setTimeout']});
  voice.remember('hq/me','1','Show progress');
  t.mock.timers.tick(300000);
  voice.remember('hq/me','2','Show the queue');
  t.mock.timers.tick(300000);
  assert.equal(voice.take('hq/me','2',false),'Show the queue');
  t.mock.timers.tick(300000);
  assert.equal(voice.take('hq/me','2'),null);
});

test('reviewing a transcript is private to the speaker and channel and does not teach it',()=>{
  voice.remember('channel/owner','123','check the queue');
  assert.equal(voice.take('channel/someone','123'),null);
  assert.equal(voice.take('dm/owner','123'),null);
  assert.equal(voice.take('channel/owner','122'),null);
  assert.equal(voice.take('channel/owner','123',false),'check the queue');
  assert.equal(voice.take('channel/owner','123'),'check the queue');
  assert.equal(voice.take('channel/owner','123'),null);
  assert.deepEqual(tasks.loadPhrases(),[]);
});

test('explicit teaching writes a labeled owner voice example using the normal phrase split',()=>{
  const phrase='how is the queue doing';
  tasks.teachVoice(phrase,'look','hub');
  const file=path.join(home,'hub/training/examples.jsonl');
  const entry=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(entry.meta.key,'phrase:'+phrase);
  assert.equal(entry.meta.source,'voice');
  assert.equal(entry.meta.verdict,'owner taught');
  assert.deepEqual(JSON.parse(entry.messages[2].content),{intent:'look',project:'hub',action:null});
  for (const text of ['Bridges notes','X3 notes','token=abcdefghijklmnop','[masked]']) {
    assert.throws(()=>tasks.teachVoice(text,'look','hub'));
  }
  assert.equal(tasks.loadPhrases().length,1);
});

test('rejects oversize attachments and foreign download hosts before decoding',async()=>{
  await assert.rejects(voice.transcribe({url:'https://example.com/audio',size:4}),/Unsupported/);
  await assert.rejects(voice.transcribe({url:'https://cdn.discordapp.com/attachments/a/b',size:14e6}),/Unsupported/);
});
