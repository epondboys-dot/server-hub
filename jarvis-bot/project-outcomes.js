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
  const recovered=repairs.filter(evidence.recovered).length;
  const unproven=repairs.filter(t=>verified(t) && !evidence.recovered(t)).length;
  const merged=attempts.filter(t=>t.merged && verified(t)).length;
  const suggested=attempts.filter(t=>t.suggestedFiles?.length && t.files?.length);
  const matched=suggested.filter(t=>t.suggestedFiles.some(file=>t.files.includes(file))).length;
  return [first+'/'+attempts.length+' passed first try',
    retries.length && retries.filter(t=>!t.repair && verified(t)).length+'/'+retries.length+' passed after local retry alone',
    repairs.length && recovered+'/'+repairs.length+' passed after repair',
    unproven && unproven+' passing retest(s) without verified repair evidence',
    suggested.length && matched+'/'+suggested.length+' local shortlists included a changed file',
    merged+' verified and merged'].filter(Boolean).join(' · ');
}

// A subsequent passing run clears the streak for that check only.
function recurring(rows) {
  const checks=new Map();
  for(const t of rows) {
    const seen=new Set();
    for(const r of t.checkResults || []) {
      if(!Object.hasOwn(labels,r.key) || seen.has(r.key)) continue;
      seen.add(r.key);
      if(r.status==='passed') checks.delete(r.key);
      if(['failed','unverified'].includes(r.status)) {
        const failures=checks.get(r.key) || [];
        failures.push(t.id);
        checks.set(r.key,failures);
      }
    }
  }
  return [...checks].filter(([,ids])=>ids.length>=2).map(([key,ids])=>
    labels[key]+' failed or unverified on '+ids.length+' tasks, latest '+ids.at(-1));
}

function analyze(tasks,{channel,repo,now=Date.now(),waiting=()=>false}) {
  const scoped=tasks.filter(t=>channel && t.channel===channel && t.repo===repo && t.profile==='owner' &&
    t.kind==='plan' && !t.dismissed && !['discarded','superseded'].includes(t.status) && /^T\d+$/.test(t.id));
  const finished=scoped.filter(t=>['done','failed','interrupted'].includes(t.status) && Date.parse(t.finished)<=now)
    .sort((a,b)=>Date.parse(a.finished)-Date.parse(b.finished) || a.n-b.n);
  const recent=finished.filter(t=>Date.parse(t.finished)>now-7*DAY);
  const previous=finished.filter(t=>Date.parse(t.finished)>now-14*DAY && Date.parse(t.finished)<=now-7*DAY);
  const failures=recurring([...previous,...recent]);
  const issues=[...failures];
  const stalled=scoped.filter(t=>!t.merged && !t.queued && !waiting(t) &&
    (t.status==='planned' || (t.status==='done' && !t.empty) || t.status==='interrupted'))
    .map(t=>({id:t.id,days:Math.floor((now-Math.max(...[t.created,t.finished,t.approved,t.pushed]
      .map(value=>Date.parse(value || '') || 0)))/DAY)}))
    .filter(t=>t.days>=3 && t.days<14).sort((a,b)=>b.days-a.days);
  if(stalled.length) issues.push(stalled.length+' waiting 3+ days, oldest '+stalled[0].id+' ('+stalled[0].days+'d)');
  const latest=finished.filter(t=>t.checkResults?.length).at(-1);
  if(latest?.checkedHead && latest.merged && latest.mergedHead!==latest.checkedHead)
    issues.push(latest.id+' · merged revision '+(latest.mergedHead?'differs from tested revision':'unconfirmed'));
  if(latest)for(const r of latest.checkResults) {
    if(Object.hasOwn(labels,r.key) && r.status==='unverified' && r.reason==='test coverage changed')
      issues.push(labels[r.key]+' · '+latest.id+(r.retry?' retry':' repair')+' needs review · compare test discovery, skips and expected failures');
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
    else if(latest.checkResults.some(r=>r.status==='failed')) result='failed';
    else if((latest.reviewRequired || latest.review) && latest.review?.result!=='clear') result='review needed';
    const checks=latest.workflow?.checks?.filter(key=>Object.hasOwn(labels,key)).map(key=>labels[key]).join(', ');
    lines.push(['Last checks '+latest.id,result,checks,days?days+'d ago':'within 24h'].filter(Boolean).join(' · '));
  }
  if(current) lines.push('Last 7d · '+current);
  if(prior) lines.push('Previous 7d · '+prior);
  return {issues,lines,failures};
}

function plannerContext(task,tasks,now=Date.now()) {
  if(!task.autopilot || task.profile!=='owner') return '';
  const {failures}=analyze(tasks,{channel:task.channel,repo:task.repo,now});
  return failures.length?'Recent repeated check failures. Verify relevance within the standing goal before planning. '+failures.join('. '):'';
}

module.exports={analyze,plannerContext};
