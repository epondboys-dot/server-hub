'use strict';
// A paid teacher can select one reviewed hint about an abstract comparison mistake.
// No project, filename, source, user text, model output or literal is included.
const hints={
  numberLine:'Draw the passing interval on a number line. Try one value inside it and one outside it before editing.',
  edgeCases:'Trace the old expression on three probes. Identify which of those results should actually change.',
  truthTable:'Compare the old and intended outcomes for a matching literal, a different type and a missing value.',
  negation:'Write the positive condition first. Determine whether the request asks for its complement.',
  delimiters:'Pair each opener and closer, including nested calls, braces and strings.',
  splice:'Trace the statement immediately before and after the edit. Preserve the enclosing block.',
  join:'Test a value satisfying only one condition. Decide whether both conditions must hold or either is enough.',
  direction:'Read the comparison with the variable on the left. Check which side of the threshold should pass.',
  equality:'Make a truth table for exactly the limit and the closest inputs on either side.',
  threshold:'Check the limit from the requirement, including fractional offsets. Avoid assuming integer-only input.',
  polarity:'Test the matching and nonmatching branches separately. Check whether the condition is negated.',
  type:'Check the primitive type as well as the value. Strict comparisons do not convert strings or booleans.',
  value:'Verify the required literal against the request. Check both matching and nonmatching values.'
};
const numeric=['direction','threshold','equality'];
const strict=['type','value','polarity'];
function choices(facts){
  if(!Array.isArray(facts)||!facts.length||facts.length>3||facts.some(k=>typeof k!=='string'))return [];
  if(facts.length===1&&facts[0]==='syntax')return ['delimiters','splice'];
  if(facts.every(k=>k==='join'||numeric.includes(k)))return [...facts,'numberLine','edgeCases'];
  if(facts.every(k=>strict.includes(k)))return [...facts,'truthTable','negation'];
  return [];
}
function prompt(facts){
  const options=choices(facts);
  if(!options.length)return null;
  if(facts[0]==='syntax')return 'Coach a junior developer. No tools. A replacement made a previously valid file fail to parse. Choose one drill. Reply only with the exact label or skip. '+options.map(k=>k+': '+hints[k]).join(' ');
  return 'Coach a junior developer. No tools. A local comparison differed from a verified correction in these respects: '+
    facts.join(', ')+'. Choose the single most useful corrective drill among those listed. Return ONLY the exact label or skip.\n'+
    options.map(k=>k+': '+hints[k]).join('\n');
}
function reminder(grades,model,revision,kind){
  const eligible=kind==='boundary'?[...choices(numeric),'join']:choices(strict);
  const row=Object.values(grades).filter(g=>g.model===model&&g.revision&&g.revision!==revision&&
    g.firstResult===kind&&g.teacher&&eligible.includes(g.teacher.hint)&&['exact','numeric','strict'].includes(g.retry))
    .sort((a,b)=>b.at-a.at)[0];
  return row?.teacher.hint;
}
module.exports={hints,choices,prompt,reminder};
