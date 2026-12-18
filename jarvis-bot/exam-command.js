'use strict';
// `exam <model>` in HQ (Dec 17, owner: test new models; "evolve, teach, fix Jarvis"). Runs model-exam.js from the hub
// checkout (the real-code scenario needs Jarvis's own test files) comparing the brain with the given model, one run at a
// time, in the background. The exam waits whenever Jarvis is warm. When it ends, the report is posted to HQ.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function create({spawn=require('node:child_process').spawn,home=os.homedir(),fetchTags=null,now=Date.now}={}){
  let run=null;
  const checkout=path.join(home,'projects','server-hub','jarvis-bot'),log=path.join(home,'hub','bakeoff','exam-run.log');
  async function installed(cfg){
    const tags=fetchTags?await fetchTags():(await (await fetch('http://127.0.0.1:11434/api/tags',{signal:AbortSignal.timeout(5000)})).json()).models.map(m=>m.name);
    return tags;
  }
  async function start(models,cfg,{post,busy=()=>null}){
    if(run)return 'An exam is already running ('+Math.round((now()-run.at)/60000)+' min). `exam status` or `exam stop`.';
    if(busy())return 'Busy with '+busy()+'. Start the exam when Jarvis is idle.';
    if(!fs.existsSync(path.join(checkout,'model-exam.js'))||!fs.existsSync(path.join(checkout,'test')))return 'The hub checkout has no exam yet. Send `update` first.';
    const brain=cfg.OLLAMA_MODEL||'qwen4:35b-a3b',list=[...new Set([brain,...models])];
    if(list.length<2)return 'Name a model to compare with the brain ('+brain+'), for example `exam qwen3.8:27b`.';
    if(list.some(m=>!/^[\w./:-]{1,80}$/.test(m)))return 'That does not look like a model name.';
    const have=await installed(cfg).catch(()=>null);
    if(!have)return 'Ollama did not answer. Check `status`.';
    const missing=list.filter(m=>!have.includes(m));
    if(missing.length)return 'Not installed: '+missing.join(', ')+'. Download it first (ollama pull).';
    fs.mkdirSync(path.dirname(log),{recursive:true});
    const out=fs.openSync(log,'w');
    const child=spawn(process.execPath,[path.join(checkout,'model-exam.js'),'--models='+list.join(',')],
      {cwd:checkout,stdio:['ignore',out,out],env:{...process.env,EXAM_NODE_MODULES:path.join(__dirname,'node_modules')}});
    fs.closeSync(out);
    run={at:now(),models:list,child};
    child.on('exit',code=>{
      const done=run;run=null;
      const file=path.join(home,'hub','bakeoff','exam-'+new Date(done.at).toISOString().slice(0,10)+'.md');
      let text='';try{text=fs.readFileSync(file,'utf8');}catch{}
      const body=text&&code===0?text.split('\n**Missed**')[0].trim():'The exam stopped'+(code==null?'':' (exit '+code+')')+'. The log is in ~/hub/bakeoff/exam-run.log.';
      post('🧪 **Exam finished** · '+done.models.join(' vs ')+' · '+Math.round((now()-done.at)/60000)+' min\n'+body+
        '\nFull report with misses: ~/hub/bakeoff/'+path.basename(file)).catch?.(()=>{});
    });
    return '🧪 Exam started: '+list.join(' vs ')+'. Project routing, verified corrections, code, hard code, bug fixes, notes questions, bug-catching review, real Jarvis code, patches and Python. '+
      'About 45-90 minutes; it pauses when Jarvis is warm, and chat may be a few seconds slower while models swap. `exam status` to check, `exam stop` to cancel.';
  }
  function status(){
    if(!run)return 'No exam running. `exam <model>` compares a model with the brain.';
    let last='';try{last=fs.readFileSync(log,'utf8').trim().split('\n').filter(l=>!/^repo (case|skip)/.test(l)).pop()||'';}catch{}
    let answered=0;try{answered=fs.readFileSync(log,'utf8').split('\n').filter(l=>/ (routing|corrections|code|hard|fix|blindfix|facts|repo|repodiff|python) /.test(l)).length;}catch{}
    return 'Exam running '+Math.round((now()-run.at)/60000)+' min · '+run.models.join(' vs ')+' · '+answered+' answers so far'+(last?' · last: '+last.slice(0,120):'');
  }
  function stop(){
    if(!run)return 'No exam running.';
    run.child.kill('SIGTERM');return 'Stopping the exam.';
  }
  return {start,status,stop,running:()=>!!run};
}
module.exports={create};
