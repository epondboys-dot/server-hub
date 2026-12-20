'use strict';

const {labels}=require('./project-flow');
const DAY=86400000;

const evidence=require('./repair-evidence');
const {verified}=evidence;

function rates(rows) {
  const attempts=rows.filter(t=>t.autopilot && t.approvedBy==='Autopilot' && t.workflow?.checks?.length);
  if(!attempts.length) return '';
  const retried=t=>t.checkResults?.some(r=>r.retry) || t.repair?.before?.some(r=>r.retry);
  const retries=attempts.filter(retried);
  const first=attempts.filter(t=>!t.repair && !retried(t) && verified(t)).length;
  const repairs=attempts.filter(t=>t.repair);
  const leads=[...new Map(repairs.map(evidence.overlap).filter(Boolean).map(o=>[o.after,o])).values()];
  const picks=leads.filter(o=>typeof o.specialist==='boolean'&&typeof o.first==='boolean');
  const recovered=repairs.filter(evidence.recovered).length;
  const unproven=repairs.filter(t=>verified(t) && !evidence.recovered(t)).length;
  const merged=attempts.filter(t=>t.merged && verified(t)).length;
  const suggested=attempts.filter(t=>t.suggestedFiles?.length && t.files?.length);
  const matched=suggested.filter(t=>t.suggestedFiles.some(file=>t.files.includes(file))).length;
  return [first+'/'+attempts.length+' passed first try',
    retries.length && retries.filter(t=>!t.repair && verified(t)).length+'/'+retries.length+' passed after local retry alone',
    repairs.length && recovered+'/'+repairs.length+' passed after repair',
    leads.length && 'Merged repair line overlap · ranked '+leads.filter(o=>o.ranked).length+'/'+leads.length+
      ' vs original order '+leads.filter(o=>o.baseline).length+'/'+leads.length,
    picks.length && 'Merged line overlap: specialist pick '+picks.filter(o=>o.specialist).length+'/'+picks.length+' vs first suggestion '+picks.filter(o=>o.first).length+'/'+picks.length,
    unproven && unproven+' passing retest(s) without verified repair evidence',
    suggested.length && matched+'/'+suggested.length+' local shortlists included a changed file',
    merged+' verified and merged'].filter(Boolean).join(' · ');
}

// A subsequent passing run clears the streak for that check only.
function recurring(rows) {
  const checks=new Map();
  for(const t of rows) {
    if(t.cancelRequested)continue;
    const seen=new Set();
    for(const r of t.checkResults || []) {
      if(!Object.hasOwn(labels,r.key) || seen.has(r.key)) continue;
      seen.add(r.key);
      if(r.status==='passed' && t.status==='done' &&
         t.workflow?.checks?.includes(r.key) && t.checkResults.filter(c=>c.key===r.key).length===1)checks.delete(r.key);
      if(['failed','unverified'].includes(r.status)) {
        const failures=checks.get(r.key) || [];
        if(!failures.includes(t.id))failures.push(t.id);
        checks.set(r.key,failures);
      }
    }
  }
  return [...checks].filter(([,ids])=>ids.length>=2).map(([key,ids])=>
    labels[key]+' failed or unverified on '+ids.length+' tasks, latest '+ids.at(-1));
}

// Operational hints for this goal only. No log text, project data or
// model-generated instructions are copied into a proposed test.
const probes=new Map([
  ['assertion failed','Exercise the failing boundary and a neighboring valid input. Assert the intended behavior for both.'],
  ['runtime error','Reduce the exception to a minimal input and check both that input and a normal case.'],
  ['layout defect','Reproduce at the failing viewport and a second width. Assert visibility and no overflow.'],
  ['runner reported failures','Compare the failing test in isolation and in the suite. Check shared state and ordering.'],
  ['syntax or compiler error','Reproduce with the existing compiler check and verify the changed entry point is covered.'],
  ['port in use','Use isolated test ports and verify the served revision. Leave other servers running.'],
  ['database busy','Use temporary databases. Verify two isolated runs release their connections.'],
  ['resource busy','Run with separate temporary fixtures and verify cleanup after failure.']
]);
function proposals(rows){
  const groups=new Map();
  for(const t of rows){
    if(!t.autopilot || t.cancelRequested ||
       t.approvedBy!=='Autopilot' || !Array.isArray(t.workflow?.checks))continue;
    if(!groups.has(t.autopilot))groups.set(t.autopilot,new Map());
    const checks=groups.get(t.autopilot);
    for(const key of t.workflow.checks){
      if(!Object.hasOwn(labels,key))continue;
      const matches=(t.checkResults||[]).filter(c=>c.key===key);
      if(matches.length!==1){checks.delete(key);continue;}
      const [r]=matches;
      const before=t.repair?.before?.find(c=>c.key===key && c.status==='failed');
      let reason;
      if(r.status==='failed')reason=r.reason;
      else if(!t.repair && verified(t))reason=r.retry;
      else if(before && t.merged && evidence.recovered(t))reason=before.reason;
      if(!probes.has(reason)){checks.delete(key);continue;}
      const prior=checks.get(key);
      const s=prior?.reason===reason?prior:{key,reason,ids:new Set()};
      s.ids.add(t.id);
      s.last=Date.parse(t.finished);
      checks.set(key,s);
    }
  }
  return [...groups.values()].flatMap(m=>[...m.values()]).filter(s=>s.ids.size>=2)
    .sort((a,b)=>b.last-a.last).slice(0,2).map(s=>
      labels[s.key]+' · '+s.reason+' ('+[...s.ids].slice(-2).join(', ')+'). '+probes.get(s.reason));
}

// Keep recovery patterns separate from unresolved failures. Only fixed labels
// and task IDs leave this function, never runner output or repair summaries.
const prevention=new Map([
  ['database busy','Check transaction lifetime and isolate test databases.'],
  ['port in use','Check port allocation and teardown.'],
  ['resource busy','Check shared fixtures and resource cleanup.'],
  ['assertion failed','Check the affected boundary cases before editing.'],
  ['runtime error','Check input validation and missing values.'],
  ['syntax or compiler error','Check syntax and types early.'],
  ['layout defect','Check both phone and desktop widths.'],
  ['runner reported failures','Check for order dependence and shared state.']
]);
function patterns(rows,goal) {
  const groups=new Map();
  for(const t of rows){
    if(!t.autopilot || (goal && t.autopilot!==goal) || t.approvedBy!=='Autopilot' ||
       t.cancelRequested || !verified(t))continue;
    if(!groups.has(t.autopilot))groups.set(t.autopilot,new Map());
    const checks=groups.get(t.autopilot);
    for(const result of t.checkResults){
      const key=result.key;
      if(!Object.hasOwn(labels,key) || !t.workflow.checks.includes(key))continue;
      const before=t.repair?.before?.find(r=>r.key===key);
      let reason,action;
      if(!t.repair && result.retry){
        reason=result.retry;
        action='retry';
      }else if(before?.status==='failed' && t.merged && evidence.recovered(t)){
        reason=before.reason;
        action='repair';
      }else{
        if(!t.repair && !result.retry)checks.delete(key);
        continue;
      }
      if(!prevention.has(reason))continue;
      const previous=checks.get(key);
      const streak=previous?.reason===reason && previous.action===action ? previous :
        {key,reason,action,ids:new Set()};
      streak.ids.add(t.id);
      streak.last=Date.parse(t.finished);
      checks.set(key,streak);
    }
  }
  return [...groups.values()].flatMap(checks=>[...checks.values()])
    .filter(s=>s.ids.size>=2).sort((a,b)=>b.last-a.last).slice(0,2)
    .map(s=>labels[s.key]+' · '+s.reason+' · '+s.ids.size+' tasks passed after '+s.action+
      ' ('+[...s.ids].slice(-2).join(', ')+'). '+prevention.get(s.reason));
}

// Compare equivalent suites only. A reduction can be intentional, so ask for
// human review rather than instructing a builder to manufacture more tests.
function checkCoverage(task,history){
  if(!task.goalReview || !task.autopilot || task.profile!=='owner' || !task.channel ||
    task.approvedBy!=='Autopilot' || !task.workflow?.checks?.length)return;
  const base=history.filter(t=>t!==task && t.repo===task.repo && t.channel===task.channel &&
    t.profile==='owner' && t.kind==='plan' && /^T\d+$/.test(t.id) && t.n<task.n &&
    !t.cancelRequested && !t.dismissed && t.merged && t.checkedHead && verified(t) &&
    JSON.stringify(t.workflow.checks)===JSON.stringify(task.workflow.checks))
    .sort((a,b)=>b.n-a.n)[0];
  if(!base)return;
  for(const r of task.checkResults || []){
    if(r.status!=='passed' || !['hub','x3','unit','browser','firefox'].includes(r.key))continue;
    const prior=base.checkResults.find(c=>c.key===r.key);
    if(!Number.isSafeInteger(prior?.passed))continue;
    const comparable=r.counts && prior.counts;
    if(!Number.isSafeInteger(r.passed) || r.passed<prior.passed || (r.skipped||0)>(prior.skipped||0) ||
      prior.counts && (!comparable || r.counts.total<prior.counts.total ||
        r.counts.skipped>prior.counts.skipped || r.counts.expectedFailures>prior.counts.expectedFailures)){
      r.status='unverified';
      r.reason='test coverage changed';
      r.baseline=base.id;
      r.detail='Compare with merged '+base.id+' · '+prior.passed+' → '+(r.passed??'unknown')+' passed';
    }
  }
}

function analyze(tasks,{channel,repo,now=Date.now(),waiting=()=>false,goal}) {
  const scoped=tasks.filter(t=>channel && t.channel===channel && t.repo===repo && t.profile==='owner' &&
    t.kind==='plan' && !t.dismissed && !['discarded','superseded'].includes(t.status) && /^T\d+$/.test(t.id));
  const finished=scoped.filter(t=>['done','failed','interrupted'].includes(t.status) && Date.parse(t.finished)<=now)
    .sort((a,b)=>Date.parse(a.finished)-Date.parse(b.finished) || a.n-b.n);
  const recent=finished.filter(t=>Date.parse(t.finished)>now-7*DAY);
  const previous=finished.filter(t=>Date.parse(t.finished)>now-14*DAY && Date.parse(t.finished)<=now-7*DAY);
  const window=[...previous,...recent].filter(t=>!goal || t.autopilot===goal);
  const failures=recurring(window);
  const candidates=proposals(window);
  const recoveries=patterns([...previous,...recent],goal);
  const issues=[...failures];
  const stalled=scoped.filter(t=>!t.merged && !t.queued && !waiting(t) &&
    (t.status==='planned' || (t.status==='done' && !t.empty) || t.status==='interrupted'))
    .map(t=>({id:t.id,days:Math.floor((now-Math.max(...[t.created,t.finished,t.approved,t.pushed]
      .map(value=>Date.parse(value || '') || 0)))/DAY)}))
    .filter(t=>t.days>=3 && t.days<14).sort((a,b)=>b.days-a.days);
  if(stalled.length) issues.push(stalled.length+' waiting 3+ days, oldest '+stalled[0].id+' ('+stalled[0].days+'d)');
  const latest=finished.findLast(t=>t.checkResults?.length || evidence.missingChecks(t).length);
  if(latest && evidence.missingChecks(latest).length){
    const missing=evidence.missingChecks(latest).map(k=>Object.hasOwn(labels,k)?labels[k]:'unknown check');
    issues.push(latest.id+' · missing results for '+missing.join(', '));
  }
  if(latest?.checkedHead && latest.merged && latest.mergedHead!==latest.checkedHead)
    issues.push(latest.id+' · merged revision '+(latest.mergedHead?'differs from tested revision':'unconfirmed'));
  if(latest)for(const r of latest.checkResults || []) {
    if(Object.hasOwn(labels,r.key) && r.status==='unverified' && r.reason==='test coverage changed')
      issues.push(labels[r.key]+' · '+latest.id+(r.baseline?' vs '+r.baseline:r.retry?' retry':' repair')+' needs review · compare test discovery, skips and expected failures');
    if(!Object.hasOwn(labels,r.key)||!Number.isSafeInteger(r.passed)||r.status!=='passed')continue;
    const base=finished.findLast(t=>t!==latest && t.merged && verified(t) &&
      t.checkResults.some(c=>c.key===r.key && Number.isSafeInteger(c.passed)));
    if(!base)continue;
    const prior=base.checkResults.find(c=>c.key===r.key);
    if(r.passed<prior.passed || r.skipped>prior.skipped)
      issues.push(labels[r.key]+' · check test coverage · '+base.id+' → '+latest.id+' · '+prior.passed+' → '+r.passed+' passed, '+(prior.skipped||0)+' → '+(r.skipped||0)+' skipped');
    if(prior.counts && r.counts && r.counts.expectedFailures>prior.counts.expectedFailures)
      issues.push(labels[r.key]+' · '+base.id+' → '+latest.id+' · expected failures increased from '+prior.counts.expectedFailures+' to '+r.counts.expectedFailures);
  }
  const current=rates(recent), prior=rates(previous);
  const lines=[...issues];
  if(latest) {
    const days=Math.floor((now-Date.parse(latest.finished))/DAY);
    let result='unverified';
    if(verified(latest)) result='passed';
    else if(latest.checkResults?.some(r=>r.status==='failed')) result='failed';
    else if(evidence.missingChecks(latest).length)result='missing results';
    else if(evidence.reviewGap(latest)) result='review needed';
    const checks=latest.workflow?.checks?.filter(key=>Object.hasOwn(labels,key)).map(key=>labels[key]).join(', ');
    lines.push(['Last checks '+latest.id,result,checks,days?days+'d ago':'within 24h'].filter(Boolean).join(' · '));
  }
  for(const pattern of recoveries)lines.push('Prevention · '+pattern);
  for(const hint of candidates)lines.push('Suggested check · '+hint);
  if(current) lines.push('Last 7d · '+current);
  if(prior) lines.push('Previous 7d · '+prior);
  return {issues,lines,failures,recoveries,candidates};
}

function plannerContext(task,tasks,now=Date.now()) {
  if(!task.autopilot || task.profile!=='owner') return '';
  const {failures,recoveries,candidates}=analyze(tasks.filter(t=>t.id!==task.id),{channel:task.channel,repo:task.repo,now,goal:task.autopilot});
  return [
    failures.length && 'Recent repeated check failures. Verify relevance within the standing goal before planning. '+failures.join('. '),
    candidates.length && 'Suggested checks for this goal only. A repeated category may have different causes. Reproduce first. For a confirmed defect, propose a regression test that fails before the fix and passes after it. Keep setup problems separate. '+candidates.join(' '),
    recoveries.length && 'Repeated recoveries on this goal. These are hints only. Verify independently within scope. '+recoveries.join(' ')
  ].filter(Boolean).join('\n');
}

module.exports={analyze,plannerContext,checkCoverage};
