'use strict';
// Blind checks of small JavaScript/TypeScript comparisons against a verified fix.
// Interpret a fixed set of operations on primitives only. Never execute generated code.
const {predicate,guard,probes}=require('./build-practice');
function trial(problem,answer){
  if(!/\.[jt]sx?$/.test(problem.file)||problem.first!==problem.last)return null;
  const line=problem.excerpt.split('\n').find(s=>s.startsWith(problem.first+' '));
  if(!line)return null;
  const original=line.slice(line.indexOf(' ')+1);
  const parse=predicate(problem.expected)?predicate:guard;
  const before=parse(original),target=parse(problem.expected);
  if(!target||!before||before.name!==target.name)return null;
  const candidate=typeof answer==='string'&&answer.length<=1600&&parse(answer);
  const numeric=parse===predicate;
  const rules=[before,target];
  if(candidate&&candidate.name===target.name)rules.push(candidate);
  const inputs=numeric?[-1,0,1,...probes(...rules)]:
    [true,false,0,1,'','0','true','false',null,undefined,...rules.map(r=>JSON.parse(r.value))];
  const read=(p,x)=>numeric?p.test(x):((x===JSON.parse(p.value))===(p.op==='==='));
  let regressions=0,missed=0,changed=0,kept=0;
  for(const x of new Set(inputs)){
    const expected=read(target,x),change=read(before,x)!==expected;
    if(change)changed++;else kept++;
    if(!candidate||candidate.name!==target.name||read(candidate,x)!==expected){
      if(change)missed++;else regressions++;
    }
  }
  if(!changed)return null;
  return {changed,kept,missed,regressions,unsupported:!candidate||candidate.name!==target.name};
}

// A repeated revision cannot add votes. A failed duplicate wins over a success.
function progress(grades,model){
  const seen=new Map();
  if(!model||model==='unattributed')return {total:0,passed:0,review:false};
  for(const g of Object.values(grades)){
    if(!g.trial||g.model!==model||!g.revision||g.reminded||g.how!=='edit')continue;
    const t=g.trial;
    if(t.unsupported||!t.kept||!t.changed||t.regressions||t.missed||!g.pass)seen.set(g.revision,false);
    else if(!seen.has(g.revision))seen.set(g.revision,true);
  }
  const passed=[...seen.values()].filter(Boolean).length;
  return {total:seen.size,passed,review:seen.size>=8&&passed===seen.size};
}
function files(grades,model){
  const seen=new Map();
  for(const g of Object.values(grades)){
    if(!model||model==='unattributed'||g.model!==model||!g.revision||g.reminded||
       g.how!=='edit'||typeof g.wholeFile!=='boolean')continue;
    seen.set(g.revision,g.wholeFile&&seen.get(g.revision)!==false);
  }
  return {total:seen.size,passed:[...seen.values()].filter(Boolean).length};
}
function syntax(grades,model){
  const rows=Object.values(grades).filter(g=>model&&model!=='unattributed'&&g.model===model&&g.how==='edit'&&
    ['passed','failed'].includes(g.syntax));
  return {total:rows.length,passed:rows.filter(g=>g.syntax==='passed').length,
    recovered:rows.filter(g=>g.syntax==='failed'&&g.retrySyntax==='passed').length};
}
// Count only rechecked misses with both changed and preserved behavior.
function recoveries(grades,model){
  const rows=Object.values(grades).filter(g=>model&&model!=='unattributed'&&g.model===model&&
    g.how==='edit'&&g.pass===false&&g.trial&&g.retryTrial);
  const passed=rows.filter(g=>['exact','numeric','strict'].includes(g.retry)&&
    !g.retryTrial.unsupported&&g.retryTrial.changed>0&&g.retryTrial.kept>0&&
    g.retryTrial.missed===0&&g.retryTrial.regressions===0).length;
  return {total:rows.length,passed};
}
module.exports={trial,progress,files,syntax,recoveries};
