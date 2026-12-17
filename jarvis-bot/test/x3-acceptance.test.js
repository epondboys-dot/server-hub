'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const {run}=require('../x3-acceptance');
test('X3 acceptance distinguishes fixture answers, partial reads and live PT evidence',async()=>{
  const load=async()=>({posts:{sessions:[],pt:[{id:'7',day:'2026-12-09',slots:[{time:'1:00 PM',who:['private-name']},{time:'1:30 PM',who:[]}]}]},problems:['missing schedule']});
  const result=await run(null,{X3_PT_CHANNEL:'8'},'9',load,async()=>'1:30 PM');
  assert.equal((result.match(/PASS/g)||[]).length,6);
  assert.match(result,/Live read incomplete:\n- missing schedule/);
  assert.match(result,/open: 1:30 PM \| occupied: 1:00 PM/);
  assert.match(result,/discord.com\/channels\/9\/8\/7/);
  assert.doesNotMatch(result,/private-name/);
});
