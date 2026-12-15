'use strict';
const {PROJECTS}=require('./project-catalog');
const {inspect}=require('./github-checks');
const names=['x3','hub','retro','crease','sixes','trading'];
const revision=s=>typeof s==='string' && /^[a-f0-9]{40}$/.test(s);

// Pull only fixed metadata into the briefing. PR text, issue titles, logs
// and filenames never become automation instructions or learning examples.
async function scan({request,owner,version,channel,tasks,only,x3,retroHost}) {
  if(!/^[a-z0-9-]{1,39}$/i.test(owner)||!channel)throw Error('Missing project scope');
  const list=names.filter(n=>!only||n===only);
  if(!list.length)return 'Choose '+names.join(', ')+'.';
  const rows=await Promise.all(list.map(async name=>{
    const repo=PROJECTS[name],slug=owner+'/'+repo;
    const read=path=>request('GET',slug+'/'+path);
    const branch=name==='crease'?'master':'main';
    const local=tasks.filter(t=>t.profile==='owner'&&t.channel===channel&&t.repo===repo&&
      /^T\d+$/.test(t.id)&&!t.dismissed&&!t.cancelRequested).sort((a,b)=>b.n-a.n);
    const last=local.find(t=>t.merged);
    const problem=local.find(t=>!t.merged&&(!last||t.n>last.n)&&
      (t.status==='failed'||t.checkResults?.some(c=>c.status==='failed')));
    const parts=[name];
    let runtime=false;
    if(name==='x3'&&x3) {
      try {
        const r=x3();
        if(r.installed){
          runtime=!r.running||r.errors.length>0;
          parts.push((r.running?'running':'stopped')+' · '+r.errors.length+' recent errors');
        }else parts.push('installation unavailable');
      }catch{parts.push('service status unavailable');}
    }
    if(name==='retro'&&retroHost)parts.push(await require('./operations-summary').site(retroHost));
    let failed=false,head,reviewFirst='';
    try {
      head=(await read('git/ref/heads/'+branch)).object.sha;
      if(!revision(head))throw Error();
      const ci=await inspect(request,slug,head);
      failed=ci.failed===true;
      parts.push(branch+' '+head.slice(0,7)+' · '+ci.label);
      if(name==='hub')parts.push(!revision(version)?'installation unknown':head===version?'installed revision matches':'installed revision differs');
    }catch{parts.push('branch unavailable');}
    if(last)parts.push('last merged '+last.id);
    if(problem)parts.push('inspect '+problem.id);
    try {
      const prs=await read('pulls?state=open&base='+branch+'&per_page=30');
      if(!Array.isArray(prs))throw Error();
      const own=prs.filter(p=>Number.isSafeInteger(p.number)&&p.base?.ref===branch&&
        p.head?.repo?.full_name?.toLowerCase()===slug.toLowerCase());
      const dep=own.find(p=>p.user?.login==='dependabot[bot]'&&!p.draft);
      const draft=own.find(p=>p.draft);
      if(draft){
        const ci=await inspect(request,slug,draft.head.sha,draft.number);
        parts.push('draft #'+draft.number+' · '+ci.label);
        if(failed&&ci.ok)reviewFirst='Review existing draft first · pr '+draft.number+' '+name+' · check whether it already fixes the failing branch.';
      }
      if(dep)parts.push('dependency #'+dep.number+' · '+(await inspect(request,slug,dep.head.sha,dep.number)).label);
      if(prs.length===30)parts.push('first 30 PRs only');
    }catch{parts.push('PR list unavailable');}
    const goal=runtime?'Investigate X3 reliability with synthetic offline tests. Reproduce one failure before fixing it. Avoid live Discord or personal data.':
      failed?'Reproduce the failed '+branch+' checks at '+head.slice(0,12)+' locally. Fix one confirmed regression and add a focused test.':
      problem?'Reproduce the latest failed local checks from '+problem.id+' against current code. Fix one confirmed regression with a focused test.':'';
    return {priority:runtime?3:failed?2:problem?1:0,line:parts.join(' · '),
      goal:reviewFirst || goal&&'Suggested goal for owner preview · start autopilot for '+name+': '+goal};
  }));
  rows.sort((a,b)=>b.priority-a.priority);
  const goal=rows.find(r=>r.goal)?.goal;
  return ['**Project checks**',...rows.map(r=>r.line),goal].filter(Boolean).join('\n');
}
module.exports={scan};
