'use strict';
const {verified,recovered}=require('./repair-evidence');
const {NAME_OF}=require('./project-catalog');
const day=86400000;
// These are bounded assignments for the existing planner and builder.
// Never convert log text, issue titles, task descriptions or file paths into policy.
const playbooks=[
  ['Fixture engineer',['database busy','port in use','resource busy'],'Check fixture isolation, unique resources and teardown. Reproduce contention before changing code.'],
  ['Layout tester',['layout defect'],'Test narrow and desktop widths. Check overflow and keyboard navigation.'],
  ['Build diagnostician',['syntax or compiler error'],'Run the smallest relevant syntax or type check before the full suite.'],
  ['Regression tester',['assertion failed','runtime error','runner reported failures'],'Reproduce the failure with a minimal synthetic example. Add a failing boundary test before the fix.'],
  ['Evidence reviewer',['test coverage changed','missing'],'Check skipped tests, lost coverage and missing evidence. Preserve the original assertions.']
];
function analyze(rows,channel,now=Date.now()){
  const groups=new Map();
  for(const t of rows){
    if(!channel||t.channel!==channel||t.kind!=='plan'||t.profile!=='owner'||!t.autopilot||
      !Object.hasOwn(NAME_OF,t.repo)||!['hub','retro','x3'].includes(NAME_OF[t.repo])||
      t.approvedBy!=='Autopilot'||t.dismissed||t.cancelRequested||!/^T\d+$/.test(t.id)||
      !['done','failed'].includes(t.status)||t.empty)continue;
    const at=Date.parse(t.finished);
    if(!(at<=now&&at>now-28*day))continue;
    const name=NAME_OF[t.repo];
    if(!groups.has(name))groups.set(name,new Map());
    groups.get(name).set(t.id,{t,at});
  }
  return [...groups].map(([key,group])=>{
    const history=[...group.values()].sort((a,b)=>a.at-b.at);
    const current=history.filter(x=>x.at>now-14*day);
    const previous=history.filter(x=>x.at<=now-14*day);
    const stats=items=>({
      total:items.length,passed:items.filter(({t})=>verified(t)&&t.goalReview).length,
      first:items.filter(({t})=>verified(t)&&t.goalReview&&!t.repair&&!t.checkResults.some(c=>c.retry)).length,
      repaired:items.filter(({t})=>t.goalReview&&recovered(t)).length
    });
    const roles=playbooks.map(([name,reasons,guide])=>{
      const checks=new Map();
      let uses=0,success=0;
      for(const {t} of current){
        if(t.specialist===name){
          uses++;
          if(verified(t)&&t.goalReview)success++;
        }
        for(const k of new Set(t.workflow?.checks||[])){
          const result=t.checkResults?.find(c=>c.key===k);
          if(result?.status==='passed'){
            if(verified(t)&&t.goalReview)checks.delete(k);
          }else if(reasons.includes(result?.reason||'missing')){
            checks.set(k,(checks.get(k)||0)+1);
          }
        }
      }
      return {name,guide,hits:Math.max(0,...checks.values()),uses,success};
    }).sort((a,b)=>b.hits-a.hits);
    return {key,current:stats(current),previous:stats(previous),roles:roles.filter(r=>r.hits>=2||r.uses)};
  });
}
function assign(t,rows,now){
  if(!t.autopilot||t.profile!=='owner'||t.kind!=='plan'||!t.goalReview||t.training!=='off')return '';
  const role=analyze(rows,t.channel,now).find(p=>p.key===NAME_OF[t.repo])?.roles.find(r=>r.hits>=2);
  if(!role)return '';
  t.specialist=role.name;
  return role.name+' guidance for this goal only. '+role.guide+' Ignore if unrelated. Keep the original scope and checks.';
}
function report(data){
  return ['**Agent outcomes · HQ** · last 14 days compared with the previous 14',
    ...data.map(({key,current:c,previous:p,roles})=>[
      key+' · verified '+c.passed+'/'+c.total+' · previous '+p.passed+'/'+p.total+' · first pass '+c.first+' · verified repairs '+c.repaired,
      ...roles.map(r=>r.name+' · '+(r.hits>=2?r.hits+' recurring failures · assigned when relevant':'watching')+
        ' · verified after assignment '+r.success+'/'+r.uses)].join('\n')),
    data.length?'Counts describe outcomes. Zero attempts means no evidence.':'No eligible completed HQ autopilot builds in 28 days.'].join('\n');
}
module.exports={analyze,assign,report};
