'use strict';
const diagnostics=require('./check-diagnostics');

// Callers supply the rows already visible to this requester. Suggestions never run commands.
function question(text) {
  return /^(?:what should (?:i|we|you) (?:work on|fix|try|do|tackle|prioritize) next|what(?:'s| is) (?:our|my|the) next (?:move|step|priority)|what needs (?:fixing|attention) first|what(?:'s| is) the top priority)[?!.]*$/i.test(text.trim().replace(/’/g,"'"));
}
function rank(t,waiting) {
  if(t.merged || t.dismissed || t.cancelRequested || !/^T\d+$/.test(t.id) || t.kind!=='plan')return null;
  if(t.queued || ['working','building','planning'].includes(t.status))
    return [5,'Already queued or underway. Wait for the result.'];
  if(waiting(t))return [5,t.status==='planned'?'Plan saved. Waiting for idle time.':'Waiting for an automatic review retry.'];
  if(!['done','failed','interrupted','planned','pushed'].includes(t.status))return null;
  const failed=t.checkResults?.find(c=>c.status!=='passed');
  if(failed)return [0,diagnostics.advice(t.checkResults) || 'Inspect the incomplete checks before publishing.'];
  if(t.status==='failed' || t.status==='interrupted')return [1,'Inspect the stopped task before retrying.'];
  if(t.status==='planned')return [3,'Review the plan before approving it.'];
  if(t.empty)return [4,'No change recorded. Check whether the original issue remains.'];
  if(require('./repair-evidence').missingChecks(t).length)
    return [0,'A planned check has no recorded result. Verify it before publishing.'];
  if(require('./repair-evidence').reviewGap(t))
    return [0,'Resolve the outstanding review before merging.'];
  if(t.pushed || t.status==='pushed')return [4,'Check the branch review on GitHub.'];
  if(!t.workflow?.checks?.length || !t.workflow.checks.every(k=>t.checkResults?.some(r=>r.key===k && r.status==='passed')) ||
    t.workflow.checks.every(k=>k==='patch'))return [2,'Review the change and verify its behavior.'];
  return [2,'Review the tested branch.'];
}
function shortlist(rows,{waiting=()=>false,now=Date.now()}={}) {
  return rows.flatMap(t=>{
    const result=rank(t,waiting);
    const time=Math.max(...[t.created,t.approved,t.finished,t.pushed].map(s=>Date.parse(s)||0));
    if(!result || result[0]!==5 && time && now-time>=14*86400000)return [];
    return [{task:t,priority:result[0],advice:result[1],time}];
  }).sort((a,b)=>a.priority-b.priority || b.time-a.time || Number(b.task.id.slice(1))-Number(a.task.id.slice(1)));
}
module.exports={question,shortlist,rank};
