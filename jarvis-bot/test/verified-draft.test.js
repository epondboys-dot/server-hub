'use strict';
require('./isolate-home');
const test=require('node:test'),assert=require('node:assert/strict');
const {publish}=require('../verified-draft');
const {PROJECTS}=require('../project-catalog');
const sha='a'.repeat(40),base='b'.repeat(40),tree='c'.repeat(40);
function fixture(){
  const job={name:'x3',repo:PROJECTS.x3,channel:'hq',drafts:true,key:'goal',task:'T2',goal:'private owner request'};
  const task={id:'T2',repo:job.repo,request:job.goal,channel:job.channel,autopilot:job.key,profile:'owner',
    kind:'plan',training:'off',approvedBy:'Autopilot',status:'done',goalReview:true,reviewRequired:true,doneBy:'claude',
    review:{result:'clear',head:sha,agent:'codex',goalLine:'app.py:2'},checkedHead:sha,checkedTree:tree,base,plannedOn:base,
    files:['app.py'],workflow:{checks:['x3']},checkResults:[{key:'x3',status:'passed'}]};
  const calls=[];
  const opts={job,task,owner:'org',save:()=>{},allowed:()=>true,
    git:a=>({branch:'jarvis/T2',status:'','rev-parse':a[1]==='HEAD'?sha:tree,show:a[2]==='--format=%P'?base:'Jarvis T2 reviewed change',
      diff:a.includes('--name-only')?'app.py':'+new line'})[a[0]],
    push:async(...a)=>calls.push(a),request:async(m,url,body)=>{
      if(m==='GET')return {object:{sha:url.endsWith('/main')?base:sha}};
      calls.push([m,url,body]);
      return {draft:true,number:7,head:{sha},base:{ref:'main'}};
    }};
  return {opts,task,job,calls};
}
test('draft publication pins revision and never copies owner text',async()=>{
  const {opts,task,calls}=fixture();
  assert.match(await publish(opts),/pull\/7/);
  assert.equal(task.pushedHead,sha);
  assert.deepEqual(calls[0],['org/'+task.repo,'jarvis/T2',sha]);
  assert.equal(calls[1][2].draft,true);
  assert.doesNotMatch(JSON.stringify(calls),/private owner/);
  await publish(opts);
  assert.equal(calls.length,2);
});
test('permissions, review, pause, paths and stale revisions stop writes',async()=>{
  for(const change of [f=>f.job.drafts=false,f=>f.job.paused=true,f=>f.job.name='crease',f=>f.task.review.agent='claude',
    f=>f.task.review.result='unavailable',f=>f.task.review.head=tree,f=>f.task.review.stage='same-agent',f=>f.task.review.stage='local',
    f=>f.task.checkedHead=tree,f=>f.task.dismissed=true,f=>f.task.checkResults=[],
    f=>f.opts.allowed=()=>false,f=>f.opts.request=async()=>({object:{sha}})]){
    const f=fixture();change(f);await publish(f.opts);assert.deepEqual(f.calls,[]);
  }
  for(const value of ['.env','secrets/key.js','.github/workflows/test.yml','private/data.py','node_modules/a.js']){
    const f=fixture(),read=f.opts.git;
    f.opts.git=a=>a.includes('--name-only')?value:read(a);
    await publish(f.opts);assert.deepEqual(f.calls,[]);
  }
});
test('pause after push prevents a second write',async()=>{
  const f=fixture();
  f.opts.allowed=()=>!f.task.pushed;
  assert.match(await publish(f.opts),/stopped/);
  assert.equal(f.calls.length,1);
});
test('only exact owner opt-in for an editable project grants draft permission',()=>{
  const state={tasks:{}},pilot=require('../autopilot').create({state,projects:PROJECTS,save:()=>{},stop:()=>{}});
  const say=(s,user='owner')=>pilot.command(s,{owner:true,channel:'hq',user});
  assert.match(say('Start autopilot for X3 with draft PRs: improve scheduling'),/automatic push/);
  assert.match(say('confirm autopilot','other'),/No current/);
  say('confirm autopilot');
  assert.equal(state.autopilot.jobs.x3.drafts,true);
  say('start autopilot for X3: improve scheduling');say('confirm autopilot');
  assert.equal(state.autopilot.jobs.x3.drafts,false);
});
