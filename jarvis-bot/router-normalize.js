'use strict';
// Dec 15 (owner): `bakeoff screen misses` showed Qwen 4 picks the right main route but pads "then": it repeats the
// main step, splits one request into sub-steps, or lists every step (the main one included) in "then", and it leaves
// order_matters unset. Shape the answer the way the owner meant it before anything runs. Live routing (tasks.js
// classify) and the router screen both use this, so the screen measures what Jarvis actually does.
const ORDER=/\b(?:then|after that|afterwards|once (?:that|it)(?:'s| is) (?:done|finished))\b|\bfirst\b[^.?!]*\b(?:then|next|after)\b/i;
const MULTI=new RegExp(['\\b(?:then|after that|afterwards|also|as well|plus)\\b',';','[.?!]\\s+[A-Za-z]',
  '\\band (?:then |also )?(?:plan|fix|add|check|look|show|run|make|update|build|research|explain|tell|give|write|remove|delete|merge|push|review|test)\\b'].join('|'),'i');
const REFUSAL=/^(?:no\b|nope\b|never ?mind\b|do not\b|don'?t\b|please (?:do not|don'?t)\b|stop\b|cancel that\b|forget it\b)/i;

const words=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function similar(a,b){
  const x=words(a),y=words(b);
  if(!x||!y||x.includes(y)||y.includes(x))return true;
  const A=new Set(x.split(' ')),B=new Set(y.split(' '));
  let both=0;
  for(const w of A)if(B.has(w))both++;
  return both/(A.size+B.size-both)>=0.6;
}
const key=s=>[s.intent,s.action||null,s.project||null,s.task||null];
const same=(a,b)=>key(a).every((v,i)=>v===key(b)[i]);
const repeat=(a,b)=>same(a,b)&&similar(a.request,b.request);

// main and then hold {intent, action, project, task, request}, with "none" already turned into null.
function shape(main,then,text,flag=false){
  const said=String(text||'').trim();
  const steps=(then||[]).filter(s=>s&&s.intent&&s.intent!=='chat');
  const orderMatters=flag===true||ORDER.test(said);
  // "No thanks", "Please do not merge anything": nothing to run.
  if(main.intent==='chat'&&REFUSAL.test(said))return {main,then:[],orderMatters:false};
  const repeats=steps.filter(s=>repeat(s,main));
  let rest=steps.filter(s=>!repeats.includes(s));
  // The model listed every step, the main one included: take its list and its order.
  if(main.intent!=='chat'&&repeats.length&&rest.length){
    const list=[];
    for(const s of steps)if(!list.some(x=>repeat(x,s)))list.push(s.request?s:{...s,request:main.request});
    return {main:list[0],then:list.slice(1),orderMatters};
  }
  // One request split into sub-steps of the same kind and project ("fix the menu" → fix, test, commit).
  if(rest.length&&!MULTI.test(said)&&rest.every(s=>s.intent===main.intent&&(s.project||null)===(main.project||null)))rest=[];
  return {main,then:rest,orderMatters};
}
module.exports={shape,similar,ORDER,MULTI,REFUSAL};
