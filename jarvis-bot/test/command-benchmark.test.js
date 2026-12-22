'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const benchmark=require('../command-benchmark'),bench=require('../model-bakeoff');
const tasks=require('../tasks'),router=require('../router-prompt');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const phrase={profile:'owner',source:'verified',route:{intent:'action',action:'usage',project:null}};
const pool=Array.from({length:30},(_,i)=>({...phrase,text:'meter reading '+i}));
const held=p=>bench.heldOut({meta:{key:'phrase:'+p.text}});
const active=pool.find(p=>!held(p));

test('permanent command checks catch overlapping handlers without dispatch or network calls',t=>{
  t.mock.method(global,'fetch',assert.fail);
  t.mock.method(tasks,'handle',assert.fail);
  assert.deepEqual(benchmark.audit(tasks),{total:57,misses:[]});
  const broken={isTaskCommand:s=>s==='confirm restart desk'||tasks.isTaskCommand(s)};
  assert.deepEqual(benchmark.audit(broken).misses,['confirm restart desk']);
  assert.match(bench.routeSummary({BAKEOFF_BACKGROUND:'off'},[]),/57\/57.*\nBackground practice disabled/);
});
test('project exam covers every router project with live schema and no action execution',async()=>{
  const cases=benchmark.synthetic(),scores=[];
  const projects=router.schema().properties.project.enum.filter(p=>p&&p!=='none');
  for(const p of projects)assert.ok(cases.some(c=>c.expected.project===p&&c.group==='switch'));
  await benchmark.evaluate('fixture',cases,async(m,messages,n,format)=>{
    assert.deepEqual(format,router.schema());
    assert.equal(messages[0].content,router.systemPrompt());
    assert.equal(messages.length,2);
    const c=cases[scores.length];
    return {text:JSON.stringify({...c.expected,task:c.task,then:c.next?[{...c.next,task:c.nextTask}]:[],order_matters:!!c.next}),secs:1};
  },(id,ok)=>scores.push({id,ok}));
  assert.equal(new Set(scores.map(s=>s.id)).size,96);
  assert.deepEqual(scores.filter(s=>!s.ok),[]);
});
test('only current verified, non-held-out eligible owner corrections enter local exams',async()=>{
  const rows=benchmark.verified([active,pool.find(held),...[{training:'off'},{source:'correction'},
    {profile:'bridges-founders'},{text:'X3 roster'},{text:'Bridges clients'},{text:'[masked]'},
    {text:'confirm restart pa pc'},{text:'password=abcdefghijkl'}].map(r=>({...active,...r}))]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].text,active.text);
  assert.deepEqual(benchmark.verified([]),[]);
  const results=[];
  await benchmark.evaluate('fixture',rows,async()=>({text:'private output',secs:0}),(...args)=>results.push(args));
  assert.equal(results[0][1],false);
  assert.doesNotMatch(JSON.stringify(results),/private|meter/);
});
test('verified feedback gets idle priority and tracks regressions without storing messages',async()=>{
  const f=require('../feedback'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'retention-'));
  const pool=f.candidates([{...active,text:'other',source:'correction'},active],'test',()=>false);
  const now=Date.now();
  await f.drill(dir,pool,async p=>{assert.equal(p.text,active.text);return true;},now);
  assert.match(f.report(dir,pool,now),/1\/1 passed/);
  const single=f.candidates([active],'test',()=>false);
  await f.drill(dir,single,async()=>false,now+86400000);
  assert.match(f.report(dir,single,now+86400000),/1 regressed.*0\/1 passed/);
  assert.doesNotMatch(fs.readFileSync(path.join(dir,'route-practice.json'),'utf8'),/meter|usage/);
});
test('a higher aggregate cannot conceal a lost route in fast advice or the exam',()=>{
  const rows=[{name:'old',ownerPassed:16},{name:'new',ownerPassed:19,regressions:1}];
  assert.match(bench.evidence('fast',Array(20),rows,true),/lost 1/);
  rows[1].regressions=0;
  assert.deepEqual(bench.evidence('fast',Array(20),rows,true),{pick:'new'});
  const report=require('../model-exam').report({models:['a','b'],at:new Date().toISOString(),suites:['routing'],scores:{},
    items:{routing:{a:{one:true,two:false,three:false},b:{one:false,two:true,three:true}}}});
  assert.match(report,/Review b before switching.*lost 1/);
});
