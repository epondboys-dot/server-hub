'use strict';
// Discover one recurring source file in verified build history. Proposals only.
// Require three independent merged revisions with replayable edits. No model calls.
const {parse,inside,fits}=require('./coding-agents');
const {NAME_OF}=require('./project-catalog');
const {mayLearn}=require('./training');
const minimum=3;
function matches(agent,lessons){
  const seen=new Set(),used=new Set(),rows=[];
  for(const l of lessons){
    if(l.contextOnly||!l.practice||!/^T\d{1,12}$/.test(l.id)||!fits(agent,l))continue;
    const {before,after,repo}=l.practice;
    if(NAME_OF[repo]!==agent.project||!mayLearn({repo,text:l.input})||
       !/^[a-f0-9]{40}$/.test(before)||!/^[a-f0-9]{40}$/.test(after)||before===after||
       seen.has(after)||used.has(l.id))continue;
    seen.add(after);used.add(l.id);rows.push(l);
  }
  return rows;
}
function discover(all,agents,exercise,now){
  if(!exercise)return null;
  const groups=new Map();
  for(const l of all){
    if(l.job!=='build'||l.contextOnly||!l.practice||!Array.isArray(l.reference?.files))continue;
    for(const file of new Set(l.reference.files)){
      if(typeof file!=='string'||file.length>120||file.endsWith('/')||!inside(file,file))continue;
      const key=l.project+'|'+file;
      if(!groups.has(key))groups.set(key,{project:l.project,file,rows:[]});
      groups.get(key).rows.push(l);
    }
  }
  const existing=Object.values(agents),candidates=[];
  for(const {project,file,rows} of groups.values()){
    if(rows.length<minimum||existing.some(a=>a.project===project&&a.scope&&
       (a.status!=='declined'||now-a.declinedAt<=30*864e5)&&
       (a.status==='proposed'||inside(a.scope,file))))continue;
    const stem=file.split('/').pop().split('.')[0].toLowerCase().replace(/_/g,'-').slice(0,12);
    const hash=require('node:crypto').createHash('sha256').update(file).digest('hex').slice(0,6);
    const spec=parse('create coding agent fix-'+stem+'-'+hash+' for '+project+' in '+file);
    if(!spec||agents[spec.id]&&!(agents[spec.id].status==='declined'&&agents[spec.id].scope===file&&now-agents[spec.id].declinedAt>30*864e5))continue;
    const eligible=matches(spec,rows);
    if(eligible.length>=minimum)candidates.push({spec,eligible});
  }
  // Bound synchronous git work in the six-hour sweep. Rotate ties across sweeps.
  let remaining=6;
  const offset=Math.floor(now/21600000)%Math.max(1,candidates.length);
  for(const {spec,eligible} of candidates.slice(offset).concat(candidates.slice(0,offset))){
    let count=0;
    for(const l of eligible){
      if(!remaining--)return null;
      try{if(exercise(l,spec.scope)?.file===spec.scope)count++;}catch{continue;}
      if(count===minimum)return {...spec,lessons:count};
    }
  }
  return null;
}
module.exports={discover,matches,minimum};
