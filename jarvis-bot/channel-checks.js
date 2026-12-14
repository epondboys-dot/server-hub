'use strict';
const {execFile}=require('node:child_process');
const python='/Users/jarvis/projects/x3-discord-admin-ai/.venv/bin/python';
const compile='import sys\ntry: compile(sys.stdin.buffer.read(), "project.py", "exec")\nexcept SyntaxError as e: print(e.lineno or 1); sys.exit(1)';

// No project commands, imports or execution. Only pass source on stdin to a
// fixed parser. Never retain diagnostics, which can include file contents.
function parse(bin,args,input,signal){
  return new Promise(resolve=>{
    const child=execFile(bin,args,{signal,timeout:3000,maxBuffer:65536,windowsHide:true,
      env:{SystemRoot:process.env.SystemRoot || ''}},(error,stdout,stderr)=>
      resolve({status:error?error.code:null,ok:!error,stdout,stderr}));
    child.stdin?.on('error',()=>{});
    child.stdin?.end(input);
  });
}
async function syntax(edits,visible,signal,runner=parse){
  let checked=0,other=0;
  for(const {path,content} of edits){
    const initial=visible.get(path)?.body;
    if(content===initial)continue;
    const py=/\.py$/i.test(path);
    if(!py && !/\.js$/i.test(path)){other++;continue;}
    signal?.throwIfAborted();
    const run=text=>runner(py?python:process.execPath,
      py?['-I','-S','-B','-c',compile]:['--check','--input-type=module','-'],
      text,signal);
    const result=await run(content);
    signal?.throwIfAborted();
    if(!result.ok){
      const line=py?Number(result.stdout):Number(result.stderr?.match(/^\[stdin\]:(\d+)/m)?.[1]);
      if(result.status!==1 || !Number.isSafeInteger(line) || line<1 || line>content.split('\n').length)
        return {problem:'Syntax checker unavailable. Ask the owner to check the local runtime.'};
      // JSX inside a .js file and pre-existing syntax issues need human review.
      const original=initial && await run(initial);
      signal?.throwIfAborted();
      if(original && !original.ok)
        return {problem:'The original file also fails this parser. Ask the owner for project-specific checks.'};
      return {problem:'Syntax check failed in '+path+' at line '+line+'.',retry:true};
    }
    checked++;
  }
  return {checked,other};
}
function summary(check){
  if(!check)return '';
  return [check.checked && 'Syntax passed on '+check.checked+' changed file(s).',
    check.other && check.other+' changed file(s) had no syntax check.'].filter(Boolean).join(' ');
}
module.exports={syntax,summary};
