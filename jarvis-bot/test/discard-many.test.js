'use strict';
require('./isolate-home');
// Dec 17: the Librarian lists ~20 finished task copies; `discard T3 T6 T8 …` handles them in one message.
const test=require('node:test'),assert=require('node:assert/strict');
const tasks=require('../tasks');
test('discard takes several ids, each handled like a single discard, unknown ids reported',async()=>{
  const st=tasks._test.state();
  for(const id of ['T3','T6','T8'])st.tasks[id]={id,n:Number(id.slice(1)),repo:'retro-game-platform',profile:'owner',channel:'hq',kind:'plan',status:'done',request:'x'};
  const out=[];
  await tasks.handle('discard T3, T6 T8 T999','owner',{},s=>out.push(s),{ownerProfile:true,channel:'hq'});
  assert.deepEqual(out,['T3 discarded.\nT6 discarded.\nT8 discarded.\nNo such task: T999.']);
  for(const id of ['T3','T6','T8'])assert.equal(st.tasks[id].status,'discarded');
  const one=[];
  st.tasks.T9={id:'T9',n:9,repo:'retro-game-platform',profile:'owner',channel:'hq',kind:'plan',status:'done',request:'x'};
  await tasks.handle('discard T9','owner',{},s=>one.push(s),{ownerProfile:true,channel:'hq'});
  assert.deepEqual(one,['T9 discarded.']);
  const bad=[];
  await tasks.handle('discard T404','owner',{},s=>bad.push(s),{ownerProfile:true,channel:'hq'});
  assert.match(bad[0],/^Usage: `discard <id>` or `discard T3 T6 T8 …`/);
});
