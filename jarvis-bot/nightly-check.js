'use strict';
// Nightly checks on the installed revision and the live local knowledge index. Only counts and missed IDs leave the checks.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
function questions(cfg){
  const base=cfg.OLLAMA_MODEL||'qwen3:30b',agent=cfg.OLLAMA_AGENT_MODEL||base;
  return [
    ['reload','How do I restart Jarvis after editing settings?','reload'],
    ['files','Which command empties the Librarian holding folder?','librarian delete'],
    ['undo','How do I undo Librarian moves?','librarian undo'],
    ['learn','When is nightly learning by default?','02:30'],
    ['index','Which command checks the last completed knowledge index?','learn status'],
    ['update','When is the default nightly Jarvis update check?','03:15'],
    ['version','Which command shows the installed version and updater queue?','update status'],
    ['heat','Which command shows the current heat level?','heat'],
    ['mission','Which command shows the purpose of Jarvis?','mission'],
    ['archive','How do I prevent a task archive from expiring?','keep tasks archive'],
    ['progress','Which command checks model exam progress?','exam status'],
    ['stop','How do I cancel a running model exam?','exam stop'],
    ['practice','How do I run the planted Hub repair exam?','exam repairs'],
    ['audit','Which command reviews disk use without deleting anything?','memory audit'],
    ['agent','Which local model is the main brain?',agent],
    ['fast','What local model handles quick chat and routing?',cfg.OLLAMA_FAST_MODEL||base],
    ['review','Which model does local first-pass review?',cfg.OLLAMA_REVIEW_MODEL||agent],
    ['eyes','Which model handles photos?',cfg.OLLAMA_VISION_MODEL||base]
  ];
}
async function quiz(cfg,answer,idle){
  const missed=[],reasons={source:0,value:0,unverified:0};
  // Diagnostic only. Even a negated command can contain the expected text.
  // Record question IDs only and never turn a partial match into a pass.
  const containsTarget=[];
  let retries=0;
  for(const [id,q,target] of questions(cfg)){
    if(!idle())return null;
    const prompt=q+' Give only the exact command, time or model tag and citation.';
    let reply;
    try{reply=await answer(prompt);}
    catch(e){
      // One retry per nightly run, only on transient local transport failure.
      // Never retry a scored answer or replay a scheduled alert.
      if(retries || !['ECONNRESET','ECONNREFUSED','EPIPE','UND_ERR_SOCKET'].includes(e?.cause?.code))throw e;
      if(!idle())return null;
      retries++;
      reply=await answer(prompt);
    }
    const [body,sources='']=String(reply).split('\n\n_Sources:_\n');
    const source=['agent','fast','review','eyes'].includes(id)?'Jarvis settings':'docs/COMMANDS.md';
    const value=body.replace(/\[\d+\]|[`*]/g,'').trim().replace(/\.$/,'');
    const reason=!sources?'unverified':
      !sources.split('\n').some(s=>s.endsWith(' server-hub · '+source))?'source':
      value.toLowerCase()!==target.toLowerCase()?'value':null;
    if(reason){missed.push(id);reasons[reason]++;}
    if(reason==='value'){
      const words=s=>s.toLowerCase().trim().replace(/\s+/g,' ');
      const expected=words(target),bodyText=words(value);
      const token=/[\p{L}\p{N}_:./-]/u;
      for(let i=bodyText.indexOf(expected);i>=0&&expected;i=bodyText.indexOf(expected,i+1)){
        if(!token.test(bodyText[i-1]||'')&&!token.test(bodyText[i+expected.length]||'')){
          containsTarget.push(id);
          break;
        }
      }
    }
  }
  return {passed:18-missed.length,missed,reasons,retries,containsTarget};
}
function count(tap){
  const n={};
  for(const [,key,value] of tap.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\r?$/gm)){
    if(Object.hasOwn(n,key))throw Error('duplicate summary');
    n[key]=Number(value);
  }
  if(Object.keys(n).length!==6||!n.pass||n.fail||n.cancelled||n.tests!==n.pass+n.skipped+n.todo)throw Error('bad summary');
  return n.pass;
}
async function suite(repo,version,run=exec){
  if(!/^[a-f0-9]{40}$/.test(version))throw Error('unknown revision');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-night-'));
  try{
    const env={HOME:root,USERPROFILE:root,TMPDIR:root,TEMP:root,TMP:root,PATH:path.dirname(process.execPath)+':/opt/homebrew/bin:/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0'};
    const opts={cwd:root,env,timeout:60000,maxBuffer:8e6};
    await run('/usr/bin/git',['clone','--no-local','--no-checkout','--',repo,'copy'],opts);
    const copy=path.join(root,'copy');
    await run('/usr/bin/git',['-C',copy,'checkout','--detach',version],opts);
    const cwd=path.join(copy,'jarvis-bot');
    if(!fs.lstatSync(cwd).isDirectory()||!fs.lstatSync(path.join(cwd,'test')).isDirectory())throw Error('missing suite');
    const r=await run(process.execPath,['--test','--test-reporter=tap'],{...opts,cwd,timeout:600000,killSignal:'SIGKILL'});
    return count(r.stdout);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
async function check(key,{repo,version,cfg,answer,idle,post,test=suite,home=os.homedir()}){
  let report,warning;
  try{
    if(key==='selfcheck'){
      report={passed:await test(repo,version)};
    }else{
      report=await quiz(cfg,answer,idle);
      if(!report)return 'partial';
      if(report.passed<16){
        const {source,value,unverified}=report.reasons;
        warning='Knowledge check '+report.passed+'/18. Missed '+report.missed.join(', ')+'. '+
          unverified+' unverified, '+source+' wrong source, '+value+' exact answer mismatches. '+
          (value?'Expected text present on '+report.containsTarget.length+' of '+value+' mismatches. ':'')+
          'Check learn status.';
      }
    }
    const dir=path.join(home,'hub','scheduled');
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    fs.writeFileSync(path.join(dir,key+'-score.json'),JSON.stringify({...report,version,at:Date.now()}),{mode:0o600});
  }catch{
    warning=key==='selfcheck'?'Nightly Hub tests failed or could not run on the installed revision. Check update status.':'Nightly knowledge check could not finish. Check learn status and local models.';
  }
  if(warning){await post(warning);throw Error('Nightly check failed');}
}
module.exports={questions,quiz,count,suite,check};
