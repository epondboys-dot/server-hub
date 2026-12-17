'use strict';
require('./isolate-home');
const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,create}=require('../hub-batch');
const slug='org/server-hub';
const repo={full_name:slug};

function fixture() {
  const prs={},writes=[];
  let updates=0,time=100;
  for(let n=76;n<=83;n++) {
    prs[n]={number:n,title:'Change '+n,changed_files:3,state:'open',mergeable:true,mergeable_state:'clean',
      head:{repo,ref:'work/'+n,sha:String(n).repeat(20)},base:{repo,ref:'main'}};
  }
  const batch=create({slug,now:()=>time,wait:async()=>{},request:async(method,path,data)=>{
    if(path.includes('/check-runs?')) {
      const sha=path.split('/')[3];
      const pr=Object.values(prs).find(p=>p.head.sha===sha);
      if(pr.repeat){
        const jobs=[1,2].map(id=>({id,check_suite:{id:id+10},head_sha:sha,name:'Hub checks',app:{slug:'github-actions'},
          details_url:'https://github.com/'+slug+'/actions/runs/'+(id+20)+'/job/'+id,
          pull_requests:[{number:pr.number,url:'https://api.github.com/repos/'+slug+'/pulls/'+pr.number,base:{ref:pr.base.ref},head:{sha}}],
          status:'completed',conclusion:'success'}));
        pr.repeat(jobs);
        return {total_count:2,check_runs:jobs};
      }
      return {total_count:1,check_runs:[{name:'Hub checks',app:{slug:'github-actions'},head_sha:sha,status:'completed',conclusion:pr.ci||'success'}]};
    }
    const n=Number(path.split('/')[3]);
    const pr=prs[n];
    if(!pr) throw Error('sensitive API response');
    if(method==='GET') {
      const {repeat,...response}=pr;
      return structuredClone(response);
    }
    writes.push([method,n,data]);
    if(method==='PATCH') {
      if(pr.rejectBase) throw Error('sensitive API response');
      pr.base.ref=data.base;
      if(pr.changed) pr.head.sha='f'.repeat(40);
      if(pr.lost) throw Error('lost response');
      return pr;
    }
    if(pr.reject) throw Error('sensitive API response');
    if(!pr.uncertain) pr.merged=true;
    if(pr.lost) throw Error('lost response');
    return {merged:true};
  }});
  const send=(text,options={})=>batch.run(parse(text),{user:'1',channel:'hq',owner:true,update:()=>updates++,...options});
  return {prs,writes,send,updates:()=>updates,expire:()=>time+=600000};
}

test('retargeted stack accepts two distinct successful suites for one PR and waits for the second',async()=>{
  const f=fixture();
  f.prs[76].merged=true;
  f.prs[77].base={repo,ref:'work/76',sha:f.prs[76].head.sha};
  let reads=0;
  f.prs[77].repeat=jobs=>{if(++reads===1)jobs[1].status='queued';};
  await f.send('update 76-77');
  assert.match(await f.send('confirm merge 76-77 and update'),/Merged now #77/);
  assert.equal(reads,2);
  assert.deepEqual(f.writes.map(([m,n])=>m+n),['PATCH77','PUT77']);
  assert.equal(f.updates(),1);
});

test('duplicate jobs cannot hide failed, skipped, unrelated or ambiguous results',async()=>{
  for(const mutate of [
    j=>j.conclusion='failure',j=>j.conclusion='skipped',j=>j.conclusion='neutral',
    j=>j.pull_requests[0].number=78,j=>j.pull_requests[0].base.ref='other',
    j=>j.pull_requests[0].head.sha='c'.repeat(40),j=>j.pull_requests=[],
    j=>j.check_suite.id=11,j=>j.details_url=j.details_url.replace('runs/22','runs/21'),
    j=>j.details_url=j.details_url.replace('org','another'),j=>j.id=1
  ]){
    const f=fixture();
    f.prs[76].repeat=jobs=>mutate(jobs[1]);
    await f.send('update 76-77');
    assert.match(await f.send('confirm merge 76-77 and update'),/Stopped at #76/);
    assert.deepEqual(f.writes,[]);
    assert.equal(f.updates(),0);
  }
});

test('a clean merge state alone cannot override failed Hub checks',async()=>{
  const f=fixture();
  f.prs[76].ci='failure';
  await f.send('update 76-77');
  assert.match(await f.send('confirm merge 76-77 and update'),/1 failed/);
  assert.deepEqual(f.writes,[]);
  assert.equal(f.updates(),0);
});

test('a pending GitHub run can settle during a batch without a second confirmation',async()=>{
  const f=fixture();
  await f.send('merge 76 and update');
  f.prs[76].mergeable_state='unstable';
  const result=f.send('confirm merge 76 and update');
  await Promise.resolve();
  await Promise.resolve();
  f.prs[76].mergeable_state='clean';
  assert.match(await result,/Merged now #76/);
  assert.equal(f.updates(),1);
});

test('phone autocorrect can preview a named PR but cannot infer digits or consent',()=>{
  assert.deepEqual(parse('Merger pr116'),parse('merge pr 116'));
  assert.deepEqual(parse('Please merger PR #116.'),parse('merge pr 116'));
  assert.equal(parse('Merge pr16').first,16);
  for(const text of ['confirm merger pr116','merger pr116 and update','merger pr116-117',
    'merger T116','merger pr116 bridges','merger 116'])assert.equal(parse(text),null);
});

test('compact merge requests keep preview, range and update semantics',()=>{
  for(const text of ['Merge116','merge#116','mergePR116','Please mergePR#116.'])
    assert.deepEqual(parse(text),parse('merge pr 116'));
  assert.deepEqual(parse('confirm merge116'),parse('confirm merge pr 116'));
  assert.deepEqual(parse('merge116–118 and update'),parse('merge 116-118 and update'));
  for(const text of ['mergeT116','merge116 x3','merge116 except 115','never merge116','merge116abc'])
    assert.equal(parse(text),null);
});

test('owner phrasing routes ranges, PR aliases and task IDs separately',()=>{
  for(const text of ['merge 76','merge pr76','confirm merge pr77','confirm merge #77']) assert.equal(parse(text).single,true);
  for(const text of ['merge 76-83','merge PR #76 through PR #83','please merge all the Jarvis updates from #76–#83']) {
    assert.equal(parse(text).label,'76-83');
    assert.equal(parse(text).update,false);
  }
  for(const text of ['update 76-83','execute all Jarvis updates from #76 to #83','merge and update 76–83','merge PRs 76-83 then update Jarvis']) {
    assert.equal(parse(text).update,true);
  }
  for(const text of ['merge T76','merge 76 x3','merge pr 76 bridges','update','update everything','merge 76-83 except 79']) assert.equal(parse(text),null);
  for(const text of ['merge 83-76','merge 0-5','merge 1-5000']) assert.ok(parse(text).error);
});

test('stacked PRs merge in order with exact commits and one update',async()=>{
  const f=fixture();
  f.prs[77].base={repo,ref:'work/76',sha:f.prs[76].head.sha};
  assert.match(await f.send('execute all Jarvis updates from #76-#83'),/retarget.*confirm merge 76-83 and update/s);
  assert.deepEqual(f.writes,[]);
  const message=await f.send('confirm merge 76-83 and update');
  assert.match(message,/merged into main/);
  assert.deepEqual(f.writes.map(([m,n])=>m+n),['PUT76','PATCH77','PUT77','PUT78','PUT79','PUT80','PUT81','PUT82','PUT83']);
  for(const [m,n,data] of f.writes) if(m==='PUT') assert.equal(data.sha,f.prs[n].head.sha);
  assert.equal(f.updates(),1);
  await f.send('confirm merge 76-83 and update');
  assert.equal(f.updates(),1);
});

test('scope, expiry, changed head and late conflicts block writes',async()=>{
  const f=fixture();
  await f.send('merge 76-78');
  for(const options of [{channel:'other'},{user:'2'},{owner:false}]) await f.send('confirm merge 76-78',options);
  await f.send('confirm merge 76-78 and update');
  f.expire();
  await f.send('confirm merge 76-78');
  await f.send('merge 76-78');
  f.prs[78].head.sha='a'.repeat(40);
  assert.match(await f.send('confirm merge 76-78'),/changed since/);
  await f.send('merge 76-78');
  f.prs[78].mergeable=false;
  assert.match(await f.send('confirm merge 76-78'),/conflict/);
  assert.deepEqual(f.writes,[]);
  assert.equal(f.updates(),0);
});

test('blocked or unrelated PRs and incomplete ranges never silently merge',async()=>{
  for(const changes of [{draft:true},{base:{repo,ref:'feature'}},{state:'closed'},{head:{repo:{full_name:'fork/hub'}}}]) {
    const f=fixture();
    Object.assign(f.prs[77],changes);
    assert.match(await f.send('merge 76-78'),/Stopped at #77/);
    assert.deepEqual(f.writes,[]);
  }
  const f=fixture();
  assert.match(await f.send('merge 76-84'),/Stopped at #84/);
  f.prs[76].mergeable_state='blocked';
  await f.send('merge 76-78');
  assert.match(await f.send('confirm merge 76-78'),/pending/);
  assert.deepEqual(f.writes,[]);
});

test('partial failure reports progress privately and retry skips merged work',async()=>{
  const f=fixture();
  f.prs[77].reject=true;
  await f.send('update 76-78');
  const result=await f.send('confirm merge 76-78 and update');
  assert.match(result,/Stopped at #77.*Confirmed merges #76/);
  assert.doesNotMatch(result,/sensitive/);
  assert.equal(f.updates(),0);
  f.prs[77].reject=false;
  await f.send('update 76-78');
  await f.send('confirm merge 76-78 and update');
  assert.deepEqual(f.writes.map(row=>row[1]),[76,77,77,78]);
  assert.equal(f.updates(),1);
});

test('uncertain merge results, concurrent confirmations and update queue failures are explicit',async()=>{
  const f=fixture();
  f.prs[76].uncertain=true;
  await f.send('merge 76-77 and update');
  const first=f.send('confirm merge 76-77 and update');
  assert.match(await f.send('confirm merge 76-77 and update'),/already running/);
  assert.match(await first,/merge unconfirmed/);
  assert.equal(f.updates(),0);
  assert.equal(f.writes.length,1);
  f.prs[76].uncertain=false;
  await f.send('merge 76-77 and update');
  assert.match(await f.send('confirm merge 76-77 and update',{update:()=>false}),/queue failed/);
  assert.equal(f.prs[77].merged,true);
});

test('merged range still allows a single explicit installation with zero writes',async()=>{
  const f=fixture();
  f.prs[76].merged=true;
  f.prs[77].merged=true;
  await f.send('update 76 through 77');
  await f.send('confirm merge 76-77 and update');
  assert.deepEqual(f.writes,[]);
  assert.equal(f.updates(),1);
});

test('a lost retarget or merge response is reconciled without repeating writes',async()=>{
  const f=fixture();
  f.prs[76].merged=true;
  f.prs[77].merged=true;
  f.prs[78].base={repo,ref:'work/77',sha:f.prs[77].head.sha};
  f.prs[78].lost=true;
  await f.send('update 76-79');
  assert.match(await f.send('confirm merge 76-79 and update'),/Merged now #78, #79/);
  assert.deepEqual(f.writes.map(([m,n])=>m+n),['PATCH78','PUT78','PUT79']);
  assert.equal(f.updates(),1);
});

test('failed retarget or changed revision still stops the batch before merge',async()=>{
  for(const key of ['rejectBase','changed']) {
    const f=fixture();
    f.prs[76].merged=true;
    f.prs[77].base={repo,ref:'work/76',sha:f.prs[76].head.sha};
    f.prs[77][key]=true;
    await f.send('update 76-78');
    const reply=await f.send('confirm merge 76-78 and update');
    assert.match(reply,/Stopped at #77/);
    assert.doesNotMatch(reply,/sensitive/);
    assert.deepEqual(f.writes.map(([m,n])=>m+n),['PATCH77']);
    assert.equal(f.updates(),0);
  }
});

test('the owner can stop a batch before the next write',async()=>{
  const f=fixture();
  await f.send('update 76-77');
  const pending=f.send('confirm merge 76-77 and update');
  assert.match(await f.send('stop the batch'),/Stopping/);
  assert.match(await pending,/Batch stopped/);
  assert.deepEqual(f.writes,[]);
  assert.equal(f.updates(),0);
});
