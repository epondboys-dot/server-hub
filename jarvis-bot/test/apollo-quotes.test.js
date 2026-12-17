require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert');
const s=require('../x3-schedule.js');
const mk=v=>({author:'Apollo',authorId:'1',id:'9',at:Date.parse('2026-12-07T20:30:00-05:00'),embeds:[{title:'Session 2 — Speed & Field',description:'x',footer:'',fields:[{name:'Time',value:'<t:1796751000:F> - <t:1796754600:t>'},{name:'<:c:1> Accepted (1)',value:v},{name:'<:x:2> Declined',value:'-'},{name:'<:q:3> Tentative',value:'-'}]}]});
test('Apollo RSVP names in block quotes are read',()=>{
  for (const v of ['> Evan Butcher','>>> Evan Butcher','>Evan Butcher','Evan Butcher']) {
    const r=s.collectPosts([mk(v)],[]).sessions[0];
    assert.deepEqual(r.accepted,['Evan Butcher']); assert.deepEqual(r.declined,[]); assert.equal(r.day,'2026-12-08');
  }
});
