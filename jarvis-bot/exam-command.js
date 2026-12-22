'use strict';
// `exam <model>` in HQ (Dec 17, owner: test new models; "evolve, teach, fix Jarvis"). Runs model-exam.js from the hub
// checkout (the real-code scenario needs Jarvis's own test files) comparing the brain with the given model, one run at a
// time, in the background. The exam waits whenever Jarvis is warm. When it ends, the report is posted to HQ.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function create({spawn=require('node:child_process').spawn,home=os.homedir(),fetchTags=null,now=Date.now}={}){
  let run=null;
  const checkout=path.join(home,'projects','server-hub','jarvis-bot'),log=path.join(home,'hub','bakeoff','exam-run.log');
  async function installed(cfg){
    const tags=fetchTags?await fetchTags():(await (await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(5000)})).json()).models.map(m=>m.name);
    return tags;
  }
  async function start(models,cfg,{post,busy=()=>null}){
    if(run)return 'An exam is already running ('+Math.round((now()-run.at)/60000)+' min). `exam status` or `exam stop`.';
    if(busy())return 'Busy with '+busy()+'. Start the exam when Jarvis is idle.';
    if(!fs.existsSync(path.join(checkout,'model-exam.js'))||!fs.existsSync(path.join(checkout,'test')))return 'The hub checkout has no exam yet. Send `update` first.';
    const lab=models[0]==='lab',research=models[0]==='research',budgets=models[0]==='review',native=models[0]==='native';
    const baseline=models[0]==='baseline',fixed=native||models[0]==='fixed',repairs=models[0]==='repairs',quick=lab||research||budgets||baseline||fixed||models[0]==='judgment'||repairs;
    const brain=cfg.OLLAMA_AGENT_MODEL||cfg.OLLAMA_MODEL||'qwen4:35b-a3b';
    if(lab&&models.length===1&&cfg.OLLAMA_REPAIR_MODEL)models=[...models,cfg.OLLAMA_REPAIR_MODEL];
    const list=budgets?[models[1]||brain]:[...new Set([brain,...(quick?models.slice(1):models)])];
    if(!quick&&list.length<2)return 'Name a model to compare with the brain ('+brain+'), for example `exam qwen3.8:27b`.';
    if(list.some(m=>!/^[\w./:-]{1,80}$/.test(m)))return 'That does not look like a model name.';
    const have=await installed(cfg).catch(()=>null);
    if(!have)return 'Ollama did not answer. Check `status`.';
    if(fixed&&models[1]==='coder'){
      const candidates=have.filter(m=>m!==brain&&/^[\w./:-]{1,80}$/.test(m)&&!/cloud/i.test(m)&&/coder|codestral|codegemma|codellama|devstral/i.test(m));
      if(!candidates.length)return 'No other installed coding tag recognized. Use `exam fixed` alone or specify an installed tag.';
      if(candidates.length>1)return 'Choose one with `exam fixed <tag>`: '+candidates.join(', ');
      list.splice(1,1,candidates[0]);
    }
    if(lab&&(list.length>2||list.some(m=>/cloud/i.test(m))))return 'Choose at most one other local lab model.';
    if((research||fixed||budgets)&&list.some(m=>/cloud/i.test(m)))return research?'Research exams require local models.':'Fixed exams require local models.';
    const missing=list.filter(m=>!have.includes(m));
    if(missing.length)return 'Not installed: '+missing.join(', ')+'. Download it first (ollama pull).';
    if(run)return 'An exam is already running.';
    if(busy())return 'Busy. Start the exam when Jarvis is idle.';
    const id=new Date(now()).toISOString().slice(0,10)+'-'+require('node:crypto').randomUUID();
    fs.mkdirSync(path.dirname(log),{recursive:true});
    const out=fs.openSync(log,'w',0o600);
    let child;
    try{child=spawn(process.execPath,[path.join(checkout,'model-exam.js'),'--models='+list.join(','),...(lab?['--suites=lab']:research?['--suites=research']:budgets?['--suites=review','--review-budgets']:baseline?['--suites=repo,review','--retry-repairs']:fixed?['--suites=fixed',...(native?['--native-thinking']:[])]:repairs?['--suites=repo','--retry-repairs']:quick?['--suites=judgment']:[])],
      {cwd:checkout,stdio:['ignore',out,out],env:{...process.env,JARVIS_EXAM_ID:id,EXAM_NODE_MODULES:path.join(__dirname,'node_modules')}});
    }finally{fs.closeSync(out);}
    run={at:now(),models:list,child,repairs,fixed,baseline,budgets,research,lab};
    const finish=code=>{
      if(run?.child!==child)return;
      const done=run;run=null;
      const file=path.join(home,'hub','bakeoff','exam-'+id+'.md');
      let text='';try{text=fs.readFileSync(file,'utf8');}catch{}
      const body=text&&code===0?text.split('\n**Missed**')[0].trim():'The exam stopped'+(code==null?'':' (exit '+code+')')+'. The log is in ~/hub/bakeoff/exam-run.log.';
      post('🧪 **Exam finished** · '+done.models.join(' vs ')+' · '+Math.round((now()-done.at)/60000)+' min\n'+body+
        (code===0&&text?'\nFull report with misses: ~/hub/bakeoff/'+path.basename(file):'')).catch?.(()=>{});
    };
    child.once('exit',finish);
    child.once('error',()=>finish(null));
    if(lab)return 'Coding lab started for '+list.join(' vs ')+'. 12 synthetic fixes each, one retry per miss. Only fixed templates run in temporary projects. Follow with exam status.';
    if(research)return 'Research exam started for '+list.join(' vs ')+'. 12 simulated lookups each, up to 24 local calls per model. No real files, actions or setting changes. Follow with exam status.';
    if(budgets)return 'Review comparison started for '+list[0]+' · up to 10 identical patch pairs at 260 and 4096 tokens. No settings change. Follow with exam status.';
    if(baseline)return "Baseline started for "+list.join(" vs ")+". Fresh Hub repairs with one retry and up to 30 clean and faulty review pairs. Keep independent review." ;
    if(fixed)return (native?'Model defaults, up to 4096 tokens per answer. ':'')+'Fixed v1 exam started · 15 cases per model · '+list.join(' vs ')+(list.length===2?' · cross-review':' · same-model second pass')+'. No code execution or model changes.';
    if(repairs)return 'Repair exam started for '+list.join(' vs ')+'. Up to 15 planted bugs each, one retry per miss. Model edits stay in memory. Follow with `exam status`.';
    if(quick)return 'Judgment exam started for '+list.join(' vs ')+'. 24 synthetic questions per model. No actions or setting changes.';
    return '🧪 Exam started: '+list.join(' vs ')+'. Project routing, judgment, verified corrections, code, hard code, bug fixes, notes questions, bug-catching review, real Jarvis code, patches and Python. '+
      'About 45-90 minutes; it pauses when Jarvis is warm, and chat may be a few seconds slower while models swap. `exam status` to check, `exam stop` to cancel.';
  }
  function status(){
    if(!run){
      const last=require('./repair-report').latest(path.join(home,'hub','bakeoff','repair-history.json'));
      if(!last)return 'No exam running. `exam <model>` compares a model with the brain.';
      return ['No exam running. Last saved repair exam · '+new Date(last.at).toISOString().slice(0,16).replace('T',' ')+' UTC',
        ...last.models.map(m=>m.model+' · '+m.first+'/'+m.total+' first try · '+m.recovered+' recovered · '+
          (m.total-m.first-m.recovered)+' unresolved'+(m.prior==null?'':' · previous first try '+m.prior+'/'+m.total+' on the same cases')+
          (m.review?' · review pairs '+m.review.paired+'/'+m.review.total+' · bugs located '+m.review.located+'/'+m.review.total+
            ' · faulty cleared '+m.review.unsafe+' · false alarms '+m.review.falseAlarms+' · incomplete pairs '+m.review.incomplete:''))].join('\n');
    }
    let lines=[],raw='';
    try{raw=fs.readFileSync(log,'utf8');lines=raw.split('\n').filter(l=>/^[\w./:-]+ (lab|research|routing|judgment|corrections|repair|reviewed|code|hard|fix|blindfix|facts|repo|repodiff|python) [\w.-]+(?::\d+)? (?:ok|miss|\d+\/\d+)(?: error)? *$/.test(l));}catch{}
    const last=lines.at(-1),answered=lines.length;
    let phase=run.fixed?' · '+answered+'/'+(30*run.models.length)+' stages scored':'';
    if(run.repairs){
      const count=/^repo cases (\d+)$/m.exec(raw);
      phase=count?' · '+answered+'/'+(Number(count[1])*run.models.length)+' cases scored':' · preparing test cases';
    }
    if(run.lab){
      const total=12*run.models.length;
      // Use only fixed milestones since the last score. Never echo free-form log text.
      const tail=raw.slice(last?raw.lastIndexOf(last)+last.length:0).split(/\r?\n/)
        .filter(l=>/^(?:lab (?:model call|retry|finalizing)|warm: waiting a minute)$/.test(l));
      const activity=answered===total?'finishing report and restoring the main model':
        tail.at(-1)==='warm: waiting a minute'?'waiting for the heat check':
        tail.includes('lab retry')?'retrying the current trial':
        tail.at(-1)==='lab model call'?'waiting for a local model answer':'preparing the next trial';
      phase=' - '+answered+'/'+total+' coding trials · '+activity;
    }
    if(run.research)phase=' - '+answered+'/'+(12*run.models.length)+' simulated lookups';
    if(run.budgets)return 'Review comparison · '+run.models[0]+' · '+Math.round((now()-run.at)/60000)+' min · '+(raw.match(/^review checkpoint$/gm)||[]).length+' of up to 40 decisions recorded.';
    if(run.baseline)phase=' · '+answered+' repair results · '+(raw.match(/^review checkpoint$/gm)||[]).length+' review decisions';
    return 'Exam running '+Math.round((now()-run.at)/60000)+' min · '+run.models.join(' vs ')+phase+' · '+answered+' results so far'+(last?' · last: '+last.slice(0,120):'');
  }
  function stop(){
    if(!run)return 'No exam running.';
    run.child.kill('SIGTERM');return 'Stopping the exam.';
  }
  return {start,status,stop,running:()=>!!run};
}
module.exports={create};
