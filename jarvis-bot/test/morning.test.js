'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {compose}=require('../morning');
function fixture(){
  const log=[];
  const options={
    cfg:{},channelId:'hq',
    health:async()=>({fresh:true}),
    tasks:{reconcileMerged:async()=>log.push('sync'),dailyDigest:()=>{log.push('digest');return 'HQ tasks';},
      autopilot:{decisions:key=>'decisions '+key,projectReport:()=> 'project info'},
      loadPhrases:()=>[],trimLog:(_,days)=>log.push(days)},
    statusText:async data=>data?.fresh?'fresh status':'no reading',
    jobs:{issues:()=>['X3 weekly · partial']},
    bakeoff:{practiceSummary:()=>'',routeSummary:()=>'routes'},
    screen:{summary:()=>'screen'},watch:{refresh:async()=>1,report:()=> 'watch'},
    needsYou:()=> 'Review plans'
  };
  return {options,log};
}
test('morning uses fresh readings, reports schedule issues and keeps the two maintenance passes',async()=>{
  const {options,log}=fixture(),result=await compose('2026-12-14',options);
  assert.equal(result.partial,false);
  assert.deepEqual(log,['sync','digest',60,60]);
  assert.match(result.text,/HQ tasks[\s\S]*fresh status[\s\S]*X3 weekly · partial[\s\S]*decisions hq[\s\S]*Review plans/);
});
test('one broken source cannot suppress decisions or claim cached readings are fresh',async()=>{
  const {options}=fixture(),fail=()=>{throw Error('PRIVATE');};
  options.health=fail;
  options.watch.refresh=fail;
  options.tasks.dailyDigest=fail;
  options.tasks.trimLog=fail;
  const result=await compose('2026-12-14',options);
  assert.equal(result.partial,true);
  assert.match(result.text,/Partial report.*fresh machine health.*daily tasks.*model watch.*log maintenance/);
  assert.match(result.text,/no reading[\s\S]*decisions hq[\s\S]*routes[\s\S]*Review plans/);
  assert.doesNotMatch(result.text,/PRIVATE|fresh status/);
  assert.equal(result.text.match(/log maintenance/g).length,1);
});
test('disabled model jobs are not invoked or reported as failures',async()=>{
  const {options}=fixture();
  options.cfg={MODEL_WATCH:'off',MODEL_SCREEN:'off'};
  options.watch.refresh=options.screen.summary=()=>assert.fail('unexpected model call');
  const result=await compose('2026-12-14',options);
  assert.equal(result.partial,false);
  assert.doesNotMatch(result.text,/watch|screen/);
});
