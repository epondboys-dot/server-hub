'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {latest,save}=require('../repair-report');
const cases=[{id:'a:1',file:'a.js',test:'a.test.js',excerpt:'private',original:'answer',failure:'evidence',from:1,to:1}];
function run(day,first,model='local'){
  return {models:[model],at:new Date(day*86400000).toISOString(),
    items:{repo:{[model]:{'a:1':first}},'after-retry':{[model]:{'a:1':true}}}};
}
test('owner repair trend matches identical exams, excludes changed prompts and exposes only counts',()=>{
  const dest=path.join(os.homedir(),'history.json');
  assert.equal(latest(dest),null);
  assert.ok(save(run(1,false),cases,dest));
  assert.equal(latest(dest).models[0].recovered,1);
  assert.ok(save(run(2,true),[{...cases[0],failure:'different'}],dest));
  assert.equal(latest(dest).models[0].prior,null);
  assert.ok(save(run(3,true,'another'),cases,dest));
  assert.equal(latest(dest).models[0].prior,null);
  assert.ok(save(run(4,true),cases,dest));
  assert.deepEqual(latest(dest).models,[{model:'local',first:1,total:1,recovered:0,prior:0}]);
  assert.doesNotMatch(fs.readFileSync(dest,'utf8'),/private|answer|evidence|a:1/);
  assert.doesNotMatch(JSON.stringify(latest(dest)),/key/);
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const rows=new Function(html.slice(html.indexOf('function repairRows('),html.indexOf('function practiceLines('))+';return repairRows')();
  assert.match(rows(latest(dest))[0][2],/Previous first try 0\/1/);
});
test('missing cases, incomplete runs and invalid counts cannot create a dashboard score',()=>{
  const dest=path.join(os.homedir(),'invalid.json');
  const bad=run(1,true);
  assert.equal(save(bad,[],dest),false);
  bad.items['after-retry'].local['a:1']=false;
  assert.equal(save(bad,cases,dest),false);
  delete bad.items.repo;
  assert.equal(save(bad,cases,dest),false);
  fs.writeFileSync(dest,JSON.stringify([{at:1234,model:'local',key:'a'.repeat(64),total:2,first:3,final:1}]));
  assert.equal(latest(dest),null);
});
test('review baseline retains paired decisions and separates weights under one tag',()=>{
  const home=os.homedir(),dir=path.join(home,'hub','bakeoff');
  fs.mkdirSync(dir,{recursive:true});
  const dest=path.join(dir,'repair-history.json');
  const rows=['123456789','234567890','345678901'].flatMap((sha,i)=>[
    {sha,kind:'clean',result:i===1?'concern':'clear'},
    {sha,kind:'bug',result:['concern','clear','unavailable'][i],at:'private:1',location:'private:1'}
  ]);
  const review=require('../review-eval').countPairs({model:'local',rows},'local');
  assert.deepEqual(review,{total:3,paired:1,located:1,clean:2,falseAlarms:1,unsafe:1,incomplete:1});
  const baseline=(day,digest)=>({...run(day,true),digests:[digest.repeat(64)],reviewStats:{local:review}});
  save(baseline(1,'a'),cases,dest);
  save(baseline(2,'b'),cases,dest);
  assert.equal(latest(dest).models[0].prior,null);
  save(baseline(3,'b'),cases,dest);
  const current=latest(dest);
  assert.equal(current.models[0].prior,1);
  assert.deepEqual(current.models[0].review,review);
  const status=require('../exam-command').create({home}).status();
  assert.match(status,/review pairs 1[/]3 .*faulty cleared 1 .*false alarms 1 .*incomplete pairs 1/);
  assert.doesNotMatch(status+JSON.stringify(current),/private|bbbbbbbb|123456789/);
  const html=fs.readFileSync(path.join(__dirname,'../local-console.html'),'utf8');
  const render=new Function(html.slice(html.indexOf('function repairRows('),html.indexOf('function practiceLines('))+';return repairRows')();
  assert.match(render(current)[0][2],/Review pairs 1[/]3/);
  review.paired=3;
  save(baseline(4,'b'),cases,dest);
  assert.equal(latest(dest).models[0].review,undefined);
});
test('both baseline reviewers receive one shared set and incomplete findings stay out of paired credit',()=>{
  const script=`
    const review=require('./review-eval');
    const cases=[{sha:'1234567890'}];
    let builds=0;
    review.buildCases=()=>++builds===1?cases:[];
    review.evaluate=async(cfg,n,model,post,repo,options)=>{
      if(options.cases!==cases)throw Error('Changed cases');
      return {model,rows:[{sha:'123456789',kind:'clean',result:'clear'},
        {sha:'123456789',kind:'bug',result:model==='a:1'?'concern':'unavailable',at:'a.js:5',location:'a.js:5'}]};
    };
    global.fetch=async()=>Response.json({models:['a','b'].map(id=>({name:id+':1',digest:id.repeat(64)}))});
    require('./heat-guard').currentLevel=async()=>0;
    require('./local-chat').post=async()=>Response.json({});
    process.argv=['node',require.resolve('./model-exam'),'--models=a:1,b:1','--suites=review'];
    require('node:module').runMain();
  `;
  const out=require('node:child_process').spawnSync(process.execPath,['-e',script],{
    cwd:path.resolve(__dirname,'..'),env:{...process.env,JARVIS_EXAM_ID:'2026-12-21-abc'},encoding:'utf8',timeout:15000});
  assert.equal(out.status,0,out.stderr);
  const result=JSON.parse(fs.readFileSync(path.join(os.homedir(),'hub','bakeoff','exam-2026-12-21-abc.json')));
  assert.equal(result.reviewStats['a:1'].paired,1);
  assert.equal(result.reviewStats['b:1'].paired,0);
  assert.equal(result.reviewStats['b:1'].incomplete,1);
});
