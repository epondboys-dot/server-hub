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
