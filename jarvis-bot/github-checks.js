'use strict';

// Editing the base of a stacked PR starts a new suite on the same head.
// Accept repeated successes only when each job has a distinct suite and
// GitHub ties every result to the exact PR being merged into main.
function repeatedRuns(jobs,slug,sha,number){
  if(!Number.isSafeInteger(number)||number<1)return false;
  const suites=new Set(),ids=new Set(),runs=new Set();
  for(const job of jobs){
    const suite=job.check_suite?.id;
    if(![suite,job.id].every(n=>Number.isSafeInteger(n)&&n>0))return false;
    const url=new URL(job.details_url);
    const path=url.pathname.toLowerCase().split('/');
    if(url.origin!=='https://github.com'||path.length!==8||path.slice(1,3).join('/')!==slug.toLowerCase()||
      path[3]!=='actions'||path[4]!=='runs'||!/^[1-9]\d*$/.test(path[5])||path[6]!=='job'||path[7]!==String(job.id))return false;
    if(!Array.isArray(job.pull_requests)||job.pull_requests.length!==1)return false;
    const pr=job.pull_requests[0];
    if(pr.number!==number||pr.head?.sha!==sha||pr.base?.ref!=='main'||
      pr.url?.toLowerCase()!=='https://api.github.com/repos/'+slug.toLowerCase()+'/pulls/'+number)return false;
    suites.add(suite);ids.add(job.id);runs.add(path[5]);
  }
  return [suites,ids,runs].every(set=>set.size===jobs.length);
}

// Report Actions separately from review apps. A skipped review is not a test result.
async function inspect(request,slug,sha,number) {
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
    const identified=!hub||required.length===1||required.length>1&&repeatedRuns(required,slug,sha,number);
    const ok=!counts.pending&&!counts.failed&&counts.passed>0&&identified&&
      (!hub||required.every(job=>job.status==='completed'&&job.conclusion==='success'));
    const summary=Object.entries(counts).filter(([,n])=>n).map(([k,n])=>n+' '+k).join(', ');
    const note=!identified?' · missing or ambiguous Hub checks':hub&&ok&&required.length>1?' · all Hub runs passed for #'+number:'';
    return {ok,failed:counts.failed>0,pending:counts.pending>0&&!counts.failed,label:'GitHub Actions · '+summary+note};
  }catch{return unknown;}
}
module.exports={inspect};
