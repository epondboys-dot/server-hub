'use strict';
// Owner brain repair history. Retain aggregate counts and exercise fingerprints only.
// Compare identical prompts and references under the same grading rules.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash,randomUUID}=require('node:crypto');
const {prompt}=require('./exam-repo');
const file=()=>path.join(os.homedir(),'hub','bakeoff','repair-history.json');
const tag=s=>typeof s==='string'&&/^[\w./:-]{1,80}$/.test(s);
function validReview(r){
  if(!r||!Number.isInteger(r.total)||r.total<1||r.total>30)return null;
  const {total,paired,located,clean,falseAlarms,unsafe,incomplete}=r;
  if(![paired,located,clean,falseAlarms,unsafe,incomplete].every(n=>Number.isInteger(n)&&n>=0&&n<=total)||
     paired>Math.min(located,clean,total-incomplete)||located+unsafe>total||clean+falseAlarms>total||
     paired<located+clean-total)return null;
  return {total,paired,located,clean,falseAlarms,unsafe,incomplete};
}
function clean(row){
  if(!row||!Number.isSafeInteger(row.at)||row.at<=0||row.at>8640000000000000||
    !/^[a-f0-9]{64}$/.test(row.key)||!tag(row.model))return null;
  const {at,key,model,first,final,total}=row;
  if(![first,final,total].every(Number.isInteger)||first<0||first>final||final>total||total<1||total>30)return null;
  const review=validReview(row.review);
  const digest=/^[a-f0-9]{64}$/.test(row.digest)?row.digest:null;
  return {at,key,model,first,final,total,...(digest?{digest}:{}),...(review?{review}:{})};
}
function history(dest){
  try{
    const stat=fs.lstatSync(dest);
    if(!stat.isFile()||stat.size>65536)return [];
    return JSON.parse(fs.readFileSync(dest,'utf8')).slice(0,60).map(clean).filter(Boolean);
  }catch{return [];}
}
function save(result,cases,dest=file()){
  if(!cases.length||new Set(cases.map(c=>c.id)).size!==cases.length)return false;
  const key=createHash('sha256').update(JSON.stringify(['restore-v3-complete-only',...cases.map(c=>[c.id,prompt(c,'lines'),c.original])])).digest('hex');
  const at=Date.parse(result.at),rows=[];
  for(const model of new Set(result.models)){
    const first=result.items.repo?.[model],last=result.items['after-retry']?.[model];
    if(!cases.every(({id})=>typeof first?.[id]==='boolean'&&typeof last?.[id]==='boolean'&&(!first[id]||last[id])))return false;
    const count=items=>cases.filter(c=>items[c.id]).length;
    const digest=result.digests?.[result.models.indexOf(model)]?.replace(/^sha256:/,'');
    const row=clean({at,key,model,digest,review:result.reviewStats?.[model],first:count(first),final:count(last),total:cases.length});
    if(!row)return false;
    rows.push(row);
  }
  const tmp=dest+'.'+randomUUID();
  fs.writeFileSync(tmp,JSON.stringify([...rows,...history(dest)].slice(0,60)),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,dest);
  return true;
}
function latest(dest=file()){
  const rows=history(dest);
  if(!rows.length)return null;
  const {at,key}=rows[0];
  return {at,models:rows.filter(r=>r.at===at&&r.key===key).slice(0,3).map(({model,first,final,total,digest,review})=>{
    const prior=rows.find(r=>r.at<at&&r.model===model&&r.digest===digest&&r.key===key&&r.total===total);
    return {model,first,total,recovered:final-first,prior:prior?.first??null,...(review?{review}:{})};
  })};
}
module.exports={save,latest};
