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
// Dec 15 (second screen run): the router also invents unrelated next steps ("add a regression test to x3" came back
// with the X3 status, the X3 schedule and the desk report) and tags task questions with a project. A next step must
// be grounded in the owner's words: its request, its action name or its task ID.
const STOP=new Set(('the a an and then to for of in on at is are was were be been what why how this that with from into about '+
  'please can could would you me my our it its do does did there here some any all just also as by or but if so up out').split(' '));
const content=s=>words(s).split(' ').filter(w=>w.length>=3&&!STOP.has(w));
const near=(a,b)=>a===b||(a.length>=4&&b.length>=4&&a.slice(0,4)===b.slice(0,4));
function grounded(step,text){
  const said=content(text),has=w=>said.some(x=>near(x,w));
  const req=content(step.request);
  if(req.length&&req.filter(has).length/req.length>=0.5)return true;
  if(step.task&&new RegExp('\\b'+step.task+'\\b','i').test(text))return true;
  if(step.action&&String(step.action).split('_').some(p=>p.length>=3&&has(p)))return true;
  return !req.length&&!step.task&&!step.action;
}
// A step for another project the owner named ("check the desk and tell me how retro is doing") is grounded even when
// the model reworded its request.
const {PROJECTS,NAME_OF}=require('./project-catalog');
const ALIASES={};
for(const [alias,repo] of Object.entries(PROJECTS)){const k=NAME_OF[repo];if(k)(ALIASES[k]||=new Set([k])).add(alias);}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/[-_]/g,'[-_ ]?');
function named(project,text){
  return [...(ALIASES[project]||[project])].some(a=>new RegExp('(?:^|[^a-z0-9])'+escape(a)+'(?![a-z0-9])','i').test(text));
}
// Questions about a task, undo and merge use the task ID; a project on them changes nothing.
const TASKLIKE=new Set(['task','undo','merge']);
const plain=s=>TASKLIKE.has(s.intent)&&s.project?{...s,project:null}:s;
const key=s=>[s.intent,s.action||null,s.project||null,s.task||null];
const same=(a,b)=>key(a).every((v,i)=>v===key(b)[i]);
const repeat=(a,b)=>same(a,b)&&similar(a.request,b.request);

// main and then hold {intent, action, project, task, request}, with "none" already turned into null.
function shape(main,then,text,flag=false){
  const said=String(text||'').trim();
  main=plain(main);
  const steps=(then||[]).filter(s=>s&&s.intent&&s.intent!=='chat').map(plain)
    .filter(s=>grounded(s,said)||s.project&&s.project!==main.project&&named(s.project,said));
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
module.exports={shape,similar,grounded,ORDER,MULTI,REFUSAL};
