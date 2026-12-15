'use strict';

// Report Actions separately from review apps. A skipped review is not a test result.
async function inspect(request,slug,sha) {
  const unknown={ok:false,label:'GitHub Actions unavailable or incomplete'};
  if(!/^[a-f0-9]{40}$/.test(sha))return unknown;
  try {
    const data=await request('GET',slug+'/commits/'+sha+'/check-runs?filter=latest&per_page=100');
    if(!Array.isArray(data.check_runs)||data.total_count!==data.check_runs.length)return unknown;
    const runs=data.check_runs.filter(r=>r.app?.slug==='github-actions');
    if(runs.some(r=>r.head_sha!==sha))return unknown;
    if(!runs.length)return {ok:false,pending:true,label:'No GitHub Actions results yet'};
    const counts={passed:0,pending:0,skipped:0,failed:0};
    for(const r of runs) {
      if(r.status!=='completed')counts.pending++;
      else if(r.conclusion==='success')counts.passed++;
      else if(['skipped','neutral'].includes(r.conclusion))counts.skipped++;
      else counts.failed++;
    }
    const required=runs.filter(r=>r.name==='Hub checks');
    const hub=slug.endsWith('/server-hub');
    const ok=!counts.pending&&!counts.failed&&counts.passed>0&&
      (!hub||(required.length===1&&required[0].status==='completed'&&required[0].conclusion==='success'));
    const summary=Object.entries(counts).filter(([,n])=>n).map(([k,n])=>n+' '+k).join(', ');
    return {ok,failed:counts.failed>0,pending:counts.pending>0&&!counts.failed,label:'GitHub Actions · '+summary+(hub&&required.length!==1?' · missing or ambiguous Hub checks':'')};
  }catch{return unknown;}
}
module.exports={inspect};
