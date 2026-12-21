'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const {cases,check,evaluate}=require('../exam-lab');
const answers=['n > 0 && n < 4','7 > n && 2 <= n','n <= 0 || n >= 13','n < 0 || 101 <= n',
  '0 <= n && 30 > n','n > 8 && n < 16','n <= 14 || n > 60','n > 4 && n < 6',
  'n <= 1 || n >= 3','n >= 0 && n < 256','n <= 29 || n > 44','n >= 1 && n <= 99'];
test('all twelve seeded defects fail and equivalent integer fixes pass exhaustive hidden checks',()=>{
  assert.equal(cases.length,12);
  for(const [i,c] of cases.entries()){
    const bad=check(c,'return '+c.bug+';');
    assert.equal(bad.issue,'behavior',c.id);
    assert.match(bad.hint,/At n = /);
    assert.equal(check(c,'return '+answers[i]+';').ok,true,c.id);
  }
});
test('source injection and unapproved syntax are rejected before compilation',()=>{
  const marker=path.join(os.homedir(),'marker');
  for(const line of [null,'return n >= 1 && n <= 3; require("fs").writeFileSync("marker","x");',
    'return n < 4 || n.x > 0;','return n > 0 && other < 4;','return n > 0 && n < 4;\n// stuff',
    'return n > process.exit();','return n > 1 || n < 4 || n > 5;','return n < 1e9;','return n < 01;'])
    assert.equal(check(cases[0],line).issue,'format');
  assert.equal(fs.existsSync(marker),false);
});
test('feedback gives only one retry and preserves independent first-attempt scores',async()=>{
  let index=0,repeat=false,calls=0;
  const scores=[];
  const result=await evaluate('fixture',async(model,messages,max,schema)=>{
    calls++;
    assert.equal(max,4096);
    assert.equal(schema.additionalProperties,false);
    const retry=messages[0].content.includes('Try again.');
    assert.equal(retry,repeat);
    if(index===0&&retry)assert.match(messages[0].content,/At n = 0/);
    let line=answers[index];
    if(index===0&&!repeat)line=cases[0].bug;
    if(index===1)line='bad()';
    if(index<2&&!repeat)repeat=true;
    else{index++;repeat=false;}
    return {secs:2,text:JSON.stringify({line:'return '+line+';'})};
  },(...args)=>scores.push(args));
  assert.equal(calls,14);
  assert.deepEqual(result,{invalid:2,recovered:1});
  assert.equal(scores.filter(([s,,,ok])=>s==='lab-first'&&ok).length,10);
  assert.equal(scores.filter(([s,,,ok])=>s==='lab-final'&&ok).length,11);
  assert.equal(scores[1][4],4);
});
test('lab CLI uses local weights and saves scores without model answers',()=>{
  const script=String.raw`
    require('./heat-guard').currentLevel=async()=>0;
    global.fetch=async()=>Response.json({models:[{name:'fake:1',digest:'a'.repeat(64)}]});
    require('./local-chat').post=async(cfg,b)=>{
      if(b.options.num_predict!==4096||!b.format)throw Error('missing response contract');
      return Response.json({done_reason:'length',message:{content:'{"line":"return n >= 1 && n <= 3;"}',thinking:'PRIVATE_SENTINEL'}});
    };
    process.argv=['node',require.resolve('./model-exam'),'--models=fake:1','--suites=lab'];
    require('node:module').runMain();
  `;
  const out=require('node:child_process').spawnSync(process.execPath,['-e',script],{
    cwd:path.resolve(__dirname,'..'),env:{...process.env,JARVIS_EXAM_ID:'2026-12-21-abc'},encoding:'utf8',timeout:15000});
  assert.equal(out.status,0,out.stderr);
  const raw=fs.readFileSync(path.join(os.homedir(),'hub','bakeoff','exam-2026-12-21-abc.json'),'utf8');
  const report=JSON.parse(raw);
  assert.equal(report.scores['lab-first']['fake:1'].passed,0);
  assert.equal(report.scores['lab-final']['fake:1'].total,12);
  assert.equal(report.usage['fake:1'].limited,24);
  assert.doesNotMatch(raw+out.stdout,/PRIVATE_SENTINEL|return n/);
});
