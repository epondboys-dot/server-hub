'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readings,ping,configured}=require('../operations-watch');
const {availability,scopesFor}=require('../gmail');
const id=n=>'aaaaaaaa-bbbb-cccc-dddd-'+String(n).padStart(12,'0');
test('health signals send empty pings only for measured healthy services',async()=>{
  const cfg={HC_BOT:id(1),HC_PA:id(2),HC_DESK:id(3),HC_OLLAMA:id(4),HC_BACKUP:id(5),HC_MORNING:id(6)};
  const sent=[];
  const send=async(url,options)=>{assert.equal(options.body,undefined);assert.equal(options.redirect,'error');sent.push(url);return {ok:true};};
  const machines=[{online:true,readings:['jarvis.ollama','jarvis.role.fast','ts.desk','jarvis.backup'].map(key=>({key,level:'ok',value:'private'}))},
    {online:false,readings:[{key:'pa.codex',level:'ok'}]}];
  await readings(cfg,{machines},send);
  assert.deepEqual(sent,[1,5,3].map(n=>'https://hc-ping.com/'+id(n)));
  assert.equal(await ping(cfg,'MORNING',send),true);
  assert.equal(configured({...cfg,HC_PA:id(1)}),-1);
  assert.equal(await ping({HC_BOT:'https://example.com'},'BOT',send),false);
  assert.equal(await ping({},'BOT',send),false);
  assert.equal(sent.length,4);
});
test('calendar adds availability only by explicit consent and never includes event metadata',async()=>{
  assert.deepEqual(scopesFor(true,true),[...scopesFor(true),'https://www.googleapis.com/auth/calendar.freebusy']);
  const text=await availability('test',async(url,opts)=>{
    assert.equal(url,'https://www.googleapis.com/calendar/v3/freeBusy');
    assert.deepEqual(JSON.parse(opts.body).items,[{id:'primary'}]);
    return {calendars:{primary:{busy:[{start:'2026-01-01T12:00:00Z',end:'2026-01-01T13:00:00Z',title:'private'}]}}};
  },Date.parse('2026-01-01T10:00:00Z'));
  assert.match(text,/1 busy/);
  assert.doesNotMatch(text,/private/);
  await assert.rejects(availability('test',async()=>({calendars:{primary:{busy:[],errors:[{}]}}})));
});
