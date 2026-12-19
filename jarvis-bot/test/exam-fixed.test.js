'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {cases,proposal,evaluate}=require('../exam-fixed');
test('fixed v1 locks all inputs and expected edits and permits only operator substitutions',()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,15);
  assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(cases)).digest('hex'),
    'd97ca2bce12a2ed1ac61decbed2175f2d861b0c9467010015ee29c2113704769');
  const expected=['const expired = now >= deadline;', 'const fits = total <= capacity;', 'return active && clear;',
    'const room = attempts < limit;', 'const local = channel === home;', 'const stop = spent || hot;',
    'const old = created < cutoff;', 'const blocked = busy || pending;', 'const lost = passed < previous;',
    'const same = tested === head;', 'const enabled = paused === false;', 'const high = bytes >= threshold;',
    'const empty = length === 0;', 'const old = age > maximum;', 'const merge = allowed && clear;'];
  cases.forEach((c,i)=>{
    const edited=proposal(c,c.line,c.op);
    assert.equal(edited[c.line-1],expected[i]);
    assert.equal(edited.filter((s,j)=>s!==c.lines[j]).length,1);
    assert.equal(proposal(c,0,c.op),null);
    assert.equal(proposal(c,'1',c.op),null);
    assert.equal(proposal(c,c.line,'|| injected() ||'),null);
  });
});
test('cross-review separates correct fixes from rubber stamps and checks both controls blind',async()=>{
  const scores=[],stages=[];
  const notes=await evaluate(['a','b'],async(model,q,s)=>{
    const c=cases.find(c=>q.startsWith(c.spec));
    assert.ok(c);
    let reply;
    if(s.properties.accept){
      assert.doesNotMatch(q,/Initial suspect|defective line|model |correct operator/);
      reply={accept:model==='b'||q.includes(proposal(c,c.line,c.op)[c.line-1])};
    }else{
      reply={line:c.line,op:model==='a'?c.op:'!=='};
    }
    return {text:JSON.stringify(reply),secs:1};
  },(...row)=>scores.push(row),(...args)=>stages.push(args));
  assert.equal(stages.length,60);
  const passes=(suite,m)=>scores.filter(([s,model,,ok])=>s===suite&&model===m&&ok).length;
  assert.equal(passes('repair','a'),15);
  assert.equal(passes('reviewed','a'),15);
  assert.equal(passes('reviewed','b'),0);
  assert.equal(passes('review-pair','a'),15);
  assert.equal(passes('review-pair','b'),0);
  assert.match(notes.join(' '),/b . faulty controls accepted 15/);
});
test('invalid answers and missing verdicts earn no credit on either control',async()=>{
  const rows=[];
  const notes=await evaluate(['solo'],async()=>({text:'{"accept":"false"}',secs:0}),(...row)=>rows.push(row));
  assert.equal(rows.length,60);
  assert.ok(rows.every(r=>r[3]===false));
  assert.match(notes.join(' '),/incomplete pairs 15/);
});
