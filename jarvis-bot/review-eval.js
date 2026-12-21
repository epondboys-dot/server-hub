'use strict';
// Measures Autopilot's review stages without paid runs: recent merged hub commits as clean changes, plus the same
// patch with one injected bug (flipped comparison or condition) on an added line. Read-only; waits while Jarvis is warm.
// Usage: node review-eval.js [cases=14] [--repo=/path] [--model=<installed tag>]   Writes ~/hub/last-review-eval[-<tag>].json.
// --model tries a candidate (for example a coding model) as the local reviewer without changing any setting.
// Dec 16 baseline (local stage, qwen4:35b-a3b, 11 reviewable cases): clean cleared 10/11, bugs flagged 4/11, 3 at the line.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {loadEnv}=require('./bot-settings');
const pilot=require('./autopilot'),heat=require('./heat-guard'),localReview=require('./local-review');
// Dec 17: more kinds of planted bug (dropped await, swapped min/max, some/every, off-by-one, and/or both ways).
const OPS=[[/===/,'!=='],[/!==/,'==='],[/&&/,'||'],[/\|\|/,'&&'],[/<=/,'<'],[/>=/,'>'],[/\btrue\b/,'false'],[/\bfalse\b/,'true'],
  [/\.some\(/,'.every('],[/\.every\(/,'.some('],[/\bMath\.max\(/,'Math.min('],[/\bMath\.min\(/,'Math.max('],[/\bawait\s+/,''],[/\+\s*1\b/,'- 1']];
function mutate(patch){
  let file='',line=0;const out=patch.split('\n');
  for(let i=0;i<out.length;i++){
    const l=out[i];
    if(l.startsWith('+++ b/')){file=l.slice(6);continue;}
    const h=/^@@ -\d+(?:,\d+)? \+(\d+)/.exec(l);if(h){line=Number(h[1])-1;continue;}
    if(l.startsWith('-')||l.startsWith('\\'))continue;
    if(l.startsWith('+')||l.startsWith(' '))line++;
    if(!l.startsWith('+')||!/\.js$/.test(file)||/(^|\/)test\//.test(file)||/^\+\s*(\/\/|\*)/.test(l))continue;
    for(const [re,to] of OPS)if(re.test(l)){out[i]=l.replace(re,to);return {patch:out.join('\n'),at:file+':'+line,op:re.source+' -> '+to};}
  }
  return null;
}
function located(r){
  return r.result==='concern' && typeof r.at==='string' && /^.+:\d+$/.test(r.at) && r.location===r.at;
}
function examRows(data,model){
  if(data.model!==model || !Array.isArray(data.rows) || !data.rows.length)throw Error('Invalid review report');
  const clean=new Map(),bug=new Map();
  for(const r of data.rows){
    const target=r.kind==='clean'?clean:r.kind==='bug'?bug:null;
    if(!target||!/^[0-9a-f]{9}$/.test(r.sha)||target.has(r.sha))throw Error('Invalid review case');
    target.set(r.sha,r);
  }
  if(!clean.size||clean.size!==bug.size)throw Error('Unpaired reviews');
  return [...clean].map(([id,c])=>{
    const b=bug.get(id);
    if(!b)throw Error('Unpaired reviews');
    return {id,clear:c.result==='clear',caught:located(b),
      incomplete:[c,b].some(r=>!['clear','concern'].includes(r.result))};
  });
}
function countPairs(data,model){
  const rows=examRows(data,model);
  return {total:rows.length,paired:rows.filter(r=>r.caught&&r.clear).length,
    located:rows.filter(r=>r.caught).length,clean:rows.filter(r=>r.clear).length,
    falseAlarms:data.rows.filter(r=>r.kind==='clean'&&r.result==='concern').length,
    unsafe:data.rows.filter(r=>r.kind==='bug'&&r.result==='clear').length,
    incomplete:rows.filter(r=>r.incomplete).length};
}
function score(rows){
  const seen=rows.filter(r=>['clear','concern'].includes(r.result)),clean=seen.filter(r=>r.kind==='clean'),bug=seen.filter(r=>r.kind==='bug');
  return {reviewed:clean.length,cleanCleared:clean.filter(r=>r.result==='clear').length,
    bugsFlagged:bug.filter(r=>r.result==='concern').length,bugsAtLine:bug.filter(located).length,guarded:rows.length-seen.length};
}
// Report only counts. Never echo a generated location, patch or verdict in HQ.
function verdictSummary(data){
  const bugs=data.rows.filter(r=>r.kind==='bug');
  const cleared=bugs.filter(r=>r.result==='clear').length;
  const elsewhere=bugs.filter(r=>r.result==='concern'&&r.location&&!located(r)).length;
  const unlocated=bugs.filter(r=>r.result==='concern'&&!r.location).length;
  const missing=bugs.filter(r=>!['clear','concern'].includes(r.result)).length;
  const flagged=data.rows.filter(r=>r.kind==='clean'&&r.result==='concern').length;
  return 'Planted bugs ('+bugs.length+'): '+bugs.filter(located).length+' located, '+cleared+' cleared, '+
    elsewhere+' other line, '+unlocated+' no location, '+missing+' no verdict. Originals flagged: '+flagged+'.';
}
function diagnostics(data){
  const counts=new Map();
  for(const r of data.rows){
    if(r.result==='clear'||located(r)||r.result==='concern'&&r.location)continue;
    const label=r.result==='manual review required'?'guarded':
      r.result==='concern'?'unlocated concern':
      ['no answer','token limit','request failed'].includes(r.issue)?r.issue:'unavailable';
    counts.set(label,(counts.get(label)||0)+1);
  }
  return [...counts].map(([label,n])=>label+' '+n).join(', ');
}
async function main(){
  const cfg=loadEnv(path.join(os.homedir(),'.jarvis-bot.env'),{required:false});
  const limit=Math.max(1,Math.min(30,Number(process.argv[2])||14));
  const repo=(process.argv.find(a=>a.startsWith('--repo='))||'').slice(7)||path.join(os.homedir(),'projects','server-hub');
  const model=(process.argv.find(a=>a.startsWith('--model='))||'').slice(8);
  await evaluate(cfg,limit,model,row=>console.log(JSON.stringify(row)),repo);
}
function buildCases(limit,repo=path.join(os.homedir(),'projects','server-hub')){
  const git=a=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',maxBuffer:8e6});
  const cases=[];
  for(const sha of git(['log','--no-merges','--format=%H','-n','300','--','jarvis-bot']).trim().split('\n')){
    if(cases.length>=limit)break;
    const patch=git(['diff','--no-ext-diff','--no-textconv',sha+'^',sha,'--','jarvis-bot']);
    const m=patch.length>=1500&&patch.length<=14000&&mutate(patch);
    if(m)cases.push({sha,subject:git(['show','-s','--format=%s',sha]).trim(),patch,files:[...patch.matchAll(/^\+\+\+ b\/(.+)$/gm)].map(x=>x[1]),m});
  }
  return cases;
}
async function evaluate(cfg,limit,model,onRow,repo,{cases=buildCases(limit,repo),long=false,save=true}={}){
  if(model&&!/^[\w./:-]{1,80}$/.test(model))throw Error('Bad model tag.');
  const runCfg=model?{...cfg,OLLAMA_AGENT_MODEL:model}:cfg;
  let issue;
  const local=localReview.create({cfg:runCfg,long,level:async()=>0,observe:value=>{issue=value;}}),rows=[];
  for(const c of cases)for(const kind of ['clean','bug']){
    for(let i=0;await heat.currentLevel({cfg}).catch(()=>3)!==0;i++){
      if(i>=20)throw Error('Machine still warm');
      console.log('warm: waiting a minute');await new Promise(r=>setTimeout(r,60000));
    }
    issue='request failed';
    const r=await pilot.review({files:c.files,doneBy:'codex',request:c.subject},{available:()=>false,run:()=>{throw Error('no paid runs');},
      fallback:true,local,diff:()=>kind==='bug'?c.m.patch:c.patch});
    const row={sha:c.sha.slice(0,9),kind,result:r.result,...(r.result==='unavailable'&&{issue}),location:r.location||null,...(kind==='bug'?{at:c.m.at,op:c.m.op}:{})};
    rows.push(row);onRow(row);
  }
  const out={at:new Date().toISOString(),model:runCfg.OLLAMA_AGENT_MODEL||runCfg.OLLAMA_MODEL,score:score(rows),rows};
  if(save)fs.writeFileSync(path.join(os.homedir(),'hub','last-review-eval'+(model?'-'+model.replace(/[^\w.-]/g,'_'):'')+'.json'),JSON.stringify(out,null,1));
  console.log('SCORE',JSON.stringify(out.score));
  return out;
}
if(require.main===module)main().catch(e=>{console.error('Review evaluation failed.');process.exitCode=1;});
module.exports={countPairs,buildCases,evaluate,mutate,score,examRows,diagnostics,verdictSummary};
