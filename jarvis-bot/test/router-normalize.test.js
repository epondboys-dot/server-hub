'use strict';
require('./isolate-home');
// Dec 15 (owner): Qwen 4 picks the right main route but pads "then". Patterns below are from `bakeoff screen misses`.
const test=require('node:test'),assert=require('node:assert/strict');
const {shape}=require('../router-normalize');
const s=(intent,project=null,action=null,request='',task=null)=>({intent,project,action,task,request});
const steps=r=>[r.main,...r.then].map(x=>[x.intent,x.project||x.action||x.task||''].join(' ').trim());

test('a repeated or split single request becomes one step',()=>{
  let r=shape(s('look','trading',null,'Where in trading is the main entry point defined?'),
    [s('look','trading',null,'Where is the main entry point')],'Where in trading is the main entry point defined?');
  assert.deepEqual(steps(r),['look trading']);
  r=shape(s('work','x3',null,'Add a regression test to x3 for an empty name.'),
    [s('work','x3',null,'Write the regression test'),s('work','x3',null,'Run the test suite'),s('work','x3',null,'Commit the change'),s('work','x3',null,'Open a PR')],
    'Add a regression test to x3 for an empty name.');
  assert.deepEqual(steps(r),['work x3'],'four sub-steps of one change');
  r=shape(s('work','sixes',null,'plese fix teh menu layout in sixes'),[s('work','sixes'),s('work','sixes'),s('work','sixes'),s('work','sixes')],'plese fix teh menu layout in sixes');
  assert.deepEqual(steps(r),['work sixes']);
  r=shape(s('look','hub'),[s('chat')],'How does this project validate input?');
  assert.deepEqual(steps(r),['look hub']);
});

test('when the model lists every step, its list and the owner\'s order win',()=>{
  const text='Explain the file layout of x3, then add a smoke test to sixes.';
  const r=shape(s('work','sixes',null,'Add a smoke test to sixes.'),
    [s('look','x3',null,'Explain the file layout of the x3 project'),s('work','sixes',null,'Add a smoke test to sixes.')],text);
  assert.deepEqual(steps(r),['look x3','work sixes']);
  assert.equal(r.orderMatters,true);
  assert.equal(r.main.request,'Explain the file layout of the x3 project');
});

test('real multi-step requests keep every step; order comes from the owner\'s words',()=>{
  let r=shape(s('action',null,'usage'),[s('work','trading',null,'Fix the navigation in the trading desk')],'Show agent usage, then fix the navigation in trading');
  assert.deepEqual(steps(r),['action usage','work trading']);
  assert.equal(r.orderMatters,true,'"then" sets the order even when the model leaves it out');
  r=shape(s('work','sixes',null,'Fix the menu'),[s('work','sixes',null,'Add a test for the goalie save')],'Plan sixes: fix the menu, then add a test for the goalie save');
  assert.deepEqual(steps(r),['work sixes','work sixes'],'two different changes in one project survive');
  r=shape(s('action','trading','desk_report'),[s('work','retro',null,'Plan the next arcade milestone')],'Check the desk and plan the next arcade milestone');
  assert.deepEqual(steps(r),['action trading','work retro']);
  assert.equal(r.orderMatters,false,'a plain list keeps quick-first ordering');
  r=shape(s('action','trading','desk_report'),[s('task',null,null,'',"T207")],'What positions are open in the trading desk? Then explain why T207 stopped.');
  assert.deepEqual(steps(r),['action trading','task T207']);
  assert.equal(r.orderMatters,true);
});

test('refusals run nothing',()=>{
  for(const text of ['No thanks','Never mind','Do not restart anything','Please do not merge anything','don\'t push that']){
    const r=shape(s('chat'),[s('merge'),s('action',null,'restart')],text);
    assert.deepEqual(r.then,[],text);
    assert.equal(r.main.intent,'chat');
  }
  assert.deepEqual(steps(shape(s('chat'),[s('look','hub',null,'check hub')],'Not now, but check hub')),['chat','look hub']);
});

test('next steps must come from the owner\'s words; task questions ignore the project',()=>{
  const text='Add a regression test to x3 for an empty name.';
  let r=shape(s('work','x3',null,text),[s('work','x3',null,text),s('action','x3','x3_status','Check the X3 gym Discord bot status'),
    s('action','x3','x3_schedule','Show the X3 gym schedule for today and upcoming'),s('action','trading','desk_report','Show the live trading desk report: equity')],text);
  assert.deepEqual(steps(r),['work x3'],'three invented reports dropped');
  r=shape(s('task','hub',null,'What did T108 change?','T108'),[s('task','hub',null,'Explain the T108 change','T108')],'What did T108 change?');
  assert.deepEqual(steps(r),['task T108']);
  assert.equal(r.main.project,null);
  r=shape(s('action','hub','machine_health'),[s('task','hub',null,'Explain why T200 stopped.','T200')],'Is the backup battery charged? Then explain why T200 stopped.');
  assert.deepEqual(steps(r),['action hub','task T200']);
  assert.equal(r.then[0].project,null);
  r=shape(s('action',null,'usage'),[s('action','trading','desk_report','Show the live trading desk report')],'Show usage and the desk report');
  assert.deepEqual(steps(r),['action usage','action trading'],'grounded by the action name');
  r=shape(s('look','retro',null,'check retro save handling'),[s('work','retro',null,'Look into how retro handles saves and plan fixes')],'check retro save handling and plan fixes');
  assert.deepEqual(steps(r).length,2,'paraphrased but grounded');
  r=shape(s('look','hub'),[s('look','hub')],'check the hub and the crease');
  assert.deepEqual(steps(r),['look hub'],'an empty repeat is still a repeat');
});

test('a reworded step for another project the owner named is kept',()=>{
  let r=shape(s('action','trading','desk_report','Show the desk'),[s('look','retro',null,'Report on the status of the retro project')],'check the desk and tell me how the arcade is doing');
  assert.deepEqual(steps(r),['action trading','look retro'],'named by alias');
  r=shape(s('look','hub'),[s('look','bridges-test',null,'Summarize recent changes')],'check hub and the bridges test copy');
  assert.deepEqual(steps(r),['look hub','look bridges-test']);
  r=shape(s('work','x3',null,'Add a regression test to x3 for an empty name.'),[s('look','retro',null,'Summarize recent changes')],'Add a regression test to x3 for an empty name.');
  assert.deepEqual(steps(r),['work x3'],'a project the owner never named stays out');
});
