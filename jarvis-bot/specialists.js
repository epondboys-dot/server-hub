'use strict';
const {verified,recovered}=require('./repair-evidence');
const {NAME_OF}=require('./project-catalog');
const {labels}=require('./project-flow');
const {advice}=require('./check-diagnostics');
const suites={hub:['hub'],x3:['x3'],retro:['unit','build','browser','firefox','layout']};
const day=86400000;
// These are bounded assignments for the existing planner and builder.
// Never convert log text, issue titles, task descriptions or file paths into policy.
const playbooks=[
  ['Fixture engineer',['database busy','port in use','resource busy'],'Check fixture isolation, unique resources and teardown. Reproduce contention before changing code.'],
  ['Layout tester',['layout defect'],'Test narrow and desktop widths. Check overflow and keyboard navigation.'],
  ['Build diagnostician',['syntax or compiler error'],'Run the smallest relevant syntax or type check before the full suite.'],
  ['Regression tester',['assertion failed','runtime error','runner reported failures'],'Reproduce the failure with a minimal synthetic example. Add a failing boundary test before the fix.'],
  ['Evidence reviewer',['test coverage changed','missing','no passing tests reported','inconsistent test summary'],'Check skipped tests, lost coverage and missing evidence. Preserve the original assertions.'],
  ['Runner investigator',['time limit','browser isolation missing'],'Check runner isolation, readiness and bounded waits. Reproduce in a temporary workspace. Never reuse or stop another server or simply raise the timeout.'],
  ['Setup investigator',['browser unavailable','missing prerequisite','layout check unavailable'],'Trace the check prerequisites and document the first missing dependency. Do not install or change settings.']
];
function analyze(rows,channel,now=Date.now()){
  const groups=new Map();
  for(const t of rows){
    if(!channel||t.channel!==channel||t.kind!=='plan'||t.profile!=='owner'||!t.autopilot||
      !Object.hasOwn(NAME_OF,t.repo)||!Object.hasOwn(suites,NAME_OF[t.repo])||
      t.approvedBy!=='Autopilot'||t.dismissed||t.cancelRequested||!/^T\d+$/.test(t.id)||
      !['done','failed'].includes(t.status)||t.empty)continue;
    const at=Date.parse(t.finished);
    if(!(at<=now&&at>now-28*day))continue;
    const name=NAME_OF[t.repo];
    if(!groups.has(name))groups.set(name,new Map());
    groups.get(name).set(t.id,{t,at});
  }
  return [...groups].map(([key,group])=>{
    const history=[...group.values()].sort((a,b)=>a.at-b.at || Number(a.t.id.slice(1))-Number(b.t.id.slice(1)));
    const current=history.filter(x=>x.at>now-14*day);
    const previous=history.filter(x=>x.at<=now-14*day);
    const stats=items=>({
      total:items.length,passed:items.filter(({t})=>verified(t)&&t.goalReview).length,
      first:items.filter(({t})=>verified(t)&&t.goalReview&&!t.repair&&!t.checkResults.some(c=>c.retry)).length,
      repaired:items.filter(({t})=>t.goalReview&&recovered(t)).length
    });
    const roles=playbooks.map(([name,reasons,guide])=>{
      const checks=new Map();
      let uses=0,success=0,unmeasured=0;
      const repeat=new Map();
      for(const {t} of current){
        if(t.specialist===name){
          const p=t.specialistPattern;
          const results=t.checkResults?.filter(r=>r.key===p?.check)||[];
          if(!p || p.name!==name || !profile(key,p) || !t.workflow?.checks?.includes(p.check) ||
             results.length!==1 || !['passed','failed'].includes(results[0].status))unmeasured++;
          else{
            uses++;
            const target=p.check+'|'+p.reason;
            if(verified(t)&&t.goalReview)success++;
            if(results[0].status==='failed' && results[0].reason===p.reason)
              repeat.set(target,(repeat.get(target)||0)+1);
            else repeat.delete(target);
          }
        }
        for(const k of new Set(t.workflow?.checks||[])){
          if(!suites[key].includes(k))continue;
          const results=(t.checkResults||[]).filter(c=>c.key===k);
          if(results.length>1)continue;
          const result=results[0];
          const reason=result?result.reason:t.status==='done'?'missing':null;
          if(result?.status==='passed'){
            if(verified(t)&&t.goalReview){
              checks.delete(k);
              for(const reason of reasons)repeat.delete(k+'|'+reason);
            }
          }else if((!result || ['failed','unverified'].includes(result.status)) && reasons.includes(reason)){
            if(!checks.has(k))checks.set(k,new Map());
            const counts=checks.get(k);
            const ids=counts.get(reason)||[];
            ids.push(t.id);
            counts.set(reason,ids);
          }
        }
      }
      const patterns=[...checks].flatMap(([check,counts])=>[...counts].map(([reason,ids])=>({check,reason,hits:ids.length,recent:ids.slice(-2),
        rethink:(repeat.get(check+'|'+reason)||0)>=2})));
      const best=patterns.sort((a,b)=>b.hits-a.hits)[0];
      return {name,guide,hits:0,...best,uses,success,unmeasured};
    }).sort((a,b)=>b.hits-a.hits);
    return {key,current:stats(current),previous:stats(previous),roles:roles.filter(r=>r.hits>=2||r.uses||r.unmeasured)};
  });
}
function profile(key,role){
  if(!role || !Object.hasOwn(suites,key) || !suites[key].includes(role.check) || !Number.isSafeInteger(role.hits) || role.hits<2)return null;
  const spec=playbooks.find(([name,reasons])=>name===role.name&&reasons.includes(role.reason));
  if(!spec)return null;
  const check=labels[role.check],failure=role.reason;
  const slug=failure.replace('syntax or compiler error','compiler').replace('inconsistent test summary','summary')
    .replace('no passing tests reported','discovery').replace('test coverage changed','coverage')
    .replace('layout check unavailable','layout-setup').replace('runner reported failures','runner')
    .replace('browser isolation missing','isolation').replace('missing prerequisite','prerequisite').replace('browser unavailable','browser-setup');
  const name='auto-'+role.check+'-'+slug.replaceAll(' ','-');
  return {name,job:'Investigate '+failure+' in '+check+' for '+key+'.',generated:true,
    checks:['Locate the '+check+' entry point and its relevant tests in this checkout.',
      'Trace the '+failure+' case without running code. '+advice([{status:'failed',reason:failure}]),
      'Look for existing evidence for this approach. '+spec[2],
      'Cite the current source. Distinguish a possible cause from a reproduced failure.']};
}
function provision(t,profiles){
  const p=profile(NAME_OF[t.repo],t.specialistPattern);
  if(!p||p.name.length>32||t.specialist!==t.specialistPattern.name||!t.autopilot||!t.goalReview||
     t.profile!=='owner'||t.training!=='off'||t.kind!=='plan')return null;
  const found=profiles.find(x=>x.repo===t.repo&&x.name===p.name);
  if(found&&!found.generated)return null;
  if(!found)profiles.push({...p,repo:t.repo});
  t.localHelper=p.name;
  return p;
}
function guidance(t){
  const p=profile(NAME_OF[t.repo],t.specialistPattern);
  if(!p||t.specialist!==t.specialistPattern.name)return '';
  const spec=playbooks.find(([name])=>name===t.specialist);
  return spec[0]+' guidance for this goal only. '+p.job+' '+spec[2]+
    (t.specialistPattern.rethink===true?' The same failure persisted after two assignments. Check a different hypothesis and state how to disprove it. If blocked, identify the missing evidence instead of repeating the fix.':'')+
    ' Ignore if unrelated. Keep the original scope and checks.';
}
function assign(t,rows,now){
  if(!t.autopilot||t.profile!=='owner'||t.kind!=='plan'||!t.goalReview||t.training!=='off')return '';
  const role=analyze(rows,t.channel,now).find(p=>p.key===NAME_OF[t.repo])?.roles.find(r=>r.hits>=2);
  if(!role)return '';
  t.specialist=role.name;
  t.specialistPattern={name:role.name,check:role.check,reason:role.reason,hits:role.hits,rethink:role.rethink};
  return guidance(t);
}
function inventory(profiles){
  const list=profiles.filter(p=>p.generated&&Object.hasOwn(suites,NAME_OF[p.repo])&&/^auto-[a-z0-9-]{1,27}$/.test(p.name));
  if(!list.length)return 'No automatic helpers yet. I build one during eligible local planning after two matching failures in 14 days.';
  return ['**Automatic local research helpers**',...Object.keys(suites).map(key=>{
    const names=list.filter(p=>NAME_OF[p.repo]===key).map(p=>p.name);
    return names.length?key+' · '+names.join(', '):'';
  }).filter(Boolean),'Ask one with `local agent ask <project> <name> <question>`. Profiles are available for research even after a failure clears.'].join('\n');
}
function report(data){
  return ['**Agent outcomes · HQ** · last 14 days compared with the previous 14',
    ...data.map(({key,current:c,previous:p,roles})=>[
      key+' · verified '+c.passed+'/'+c.total+' · previous '+p.passed+'/'+p.total+' · first pass '+c.first+' · verified repairs '+c.repaired,
      ...roles.map(r=>r.name+' · '+(r.hits>=2?r.hits+' × '+labels[r.check]+' / '+r.reason+' ('+r.recent.join(', ')+') · '+(r.rethink?'try a different hypothesis':'assigned when relevant'):'watching')+
        ' · verified after assignment '+r.success+'/'+r.uses+(r.unmeasured?' · '+r.unmeasured+' unmeasured':''))].join('\n')),
    data.length?'Counts describe outcomes. Zero attempts means no evidence.':'No eligible completed HQ autopilot builds in 28 days.'].join('\n');
}
module.exports={analyze,assign,report,provision,profile,guidance,inventory};
