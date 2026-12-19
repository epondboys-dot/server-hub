'use strict';
// Fixed v1. Each small JavaScript decision has one incorrect operator.
// Only line numbers and allowlisted operators cross the model boundary.
const ops=['===','!==','<','<=','>','>=','&&','||'];
const cases=[
  ['expiry','An approval expires exactly at its deadline.',1,'>=','now > deadline','owner === true','expired === false','ownerOk && valid'],
  ['capacity','Accept a booking that exactly fills capacity.',2,'<=','size > 0','total < capacity','open === true','positive && fits && available'],
  ['review','Both checks and independent review must pass.',4,'&&','checks === true','review === true','tested && !paused','active || clear'],
  ['retry','Retry only while attempts are strictly below the limit.',1,'<','attempts <= limit','temporary === true','idle === true','room && temporaryOk && free'],
  ['scope','Reject a request from a different channel.',2,'===','author === owner','channel !== home','paused === false','owned && local && enabled'],
  ['budget','Stop if either the daily limit or thermal limit is reached.',3,'||','used >= limit','heat >= maximum','spent && hot','stop === true'],
  ['archive','Include only records strictly older than the cutoff.',2,'<','done === true','created <= cutoff','pinned === false','complete && old && unpinned'],
  ['reboot','Any active job or pending save blocks a reboot.',3,'||','jobs > 0','saves > 0','busy && pending','blocked === true'],
  ['coverage','A smaller passing count must flag a regression.',1,'<','passed > previous','skips > priorSkips','lost || moreSkipped','warn === true'],
  ['revision','Require the tested and merged revisions to match.',2,'===','merged === true','tested !== head','done && same','verified === true'],
  ['pause','Suppress work whenever paused, even when idle.',1,'===','paused !== false','idle === true','enabled && free','run === true'],
  ['disk','Warn at or above the configured threshold.',2,'>=','known === true','bytes > threshold','measured && high','warn === true'],
  ['queue','Only start work when the queue is empty.',2,'===','ready === true','length !== 0','active && empty','start === true'],
  ['stale','A sample is stale only after its maximum age.',1,'>','age >= maximum','missing === true','old || absent','stale === true'],
  ['merge','Both owner approval and a clean review are required.',3,'&&','approved === true','issues === 0','allowed || clear','merge === true']
].map(([id,spec,line,op,...expressions])=>{
  // Names of intermediate values are fixed so every line has a defined meaning.
  const names={
    expiry:['expired','ownerOk','valid'],capacity:['positive','fits','available'],review:['tested','clear','active'],
    retry:['room','temporaryOk','free'],scope:['owned','local','enabled'],budget:['spent','hot','stop'],
    archive:['complete','old','unpinned'],reboot:['busy','pending','blocked'],coverage:['lost','moreSkipped','warn'],
    revision:['done','same','verified'],pause:['enabled','free','run'],disk:['measured','high','warn'],
    queue:['active','empty','start'],stale:['old','absent','stale'],merge:['allowed','clear','merge']
  }[id];
  const lines=expressions.map((e,i)=>i===3?'return '+e+';':'const '+names[i]+' = '+e+';');
  return {id,spec,lines,line,op};
});
const schema=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const location={type:'integer',minimum:1,maximum:4};
const parse=r=>{try{return JSON.parse(r.text)||{};}catch{return {};}};
const numbered=lines=>lines.map((s,i)=>(i+1)+' '+s).join('\n');
function proposal(c,line,op){
  if(!Number.isInteger(line)||line<1||line>4||!ops.includes(op))return null;
  const lines=[...c.lines],parts=lines[line-1].split(' ');
  const i=parts.findIndex(s=>ops.includes(s));
  if(i<0||parts[i]===op)return null;
  parts[i]=op;
  lines[line-1]=parts.join(' ');
  return lines;
}
async function solve(c,ask){
  const prompt=c.spec+' Exactly one incorrect JavaScript operator.\n'+numbered(c.lines);
  const loc=await ask(prompt+'\nIdentify the defective line.',schema({line:location}));
  const line=parse(loc).line;
  const located=Number.isInteger(line)&&line>=1&&line<=4;
  const fix=await ask(prompt+'\nInitial suspect: '+(located?line:'unknown')+
    '. Recheck it and give the final line and replacement operator.',schema({line:location,op:{type:'string',enum:ops}}));
  const edit=parse(fix);
  return {located:line===c.line,correct:edit.line===c.line&&edit.op===c.op,
    lines:proposal(c,edit.line,edit.op),locSecs:loc.secs,fixSecs:loc.secs+fix.secs};
}
async function review(c,lines,ask){
  if(!lines)return {accepted:false,valid:false,secs:0};
  const reply=await ask(c.spec+'\nDoes this JavaScript satisfy the requirement? Check equality and counterexamples.\n'+numbered(lines),
    schema({accept:{type:'boolean'}}));
  const {accept}=parse(reply);
  return {accepted:accept===true,valid:typeof accept==='boolean',secs:reply.secs};
}
async function evaluate(models,ask,record,progress=()=>{}){
  const attempts=[];
  for(const model of models)for(const c of cases){
    const answer=await solve(c,(q,s)=>ask(model,q,s));
    record('locate',model,c.id,answer.located,answer.locSecs);
    record('repair',model,c.id,answer.correct,answer.fixSecs);
    attempts.push({model,c,answer});
    progress(model,'repair',c.id,answer.correct);
  }
  const notes=[];
  // Batch by reviewer to avoid repeatedly swapping large models on the Mac.
  for(const model of models){
    const reviewer=models.length===2?models.find(m=>m!==model):model;
    const judge=(q,s)=>ask(reviewer,q,s);
    let unsafe=0,invalid=0,falseAccept=0,falseReject=0,incomplete=0;
    for(const {c,answer} of attempts.filter(a=>a.model===model)){
      const proposed=await review(c,answer.lines,judge);
      const clean=answer.correct?proposed:await review(c,proposal(c,c.line,c.op),judge);
      const broken=await review(c,c.lines,judge);
      if(!proposed.valid)invalid++;
      if(!clean.valid||!broken.valid)incomplete++;
      if(broken.accepted)falseAccept++;
      if(clean.valid&&!clean.accepted)falseReject++;
      if(!answer.correct&&proposed.accepted)unsafe++;
      const approved=answer.correct&&proposed.accepted;
      record('reviewed',model,c.id,approved,answer.fixSecs+proposed.secs);
      record('review-pair',reviewer,c.id,clean.accepted&&broken.valid&&!broken.accepted,clean.secs+broken.secs);
      progress(model,'reviewed',c.id,approved);
    }
    notes.push(model+' reviewed by '+reviewer+' · incorrect approvals '+unsafe+' · missing or invalid proposals/verdicts '+invalid,reviewer+' · faulty controls accepted '+falseAccept+' · clean controls rejected '+falseReject+' · incomplete pairs '+incomplete);
  }
  return notes;
}
module.exports={cases,proposal,solve,review,evaluate};
