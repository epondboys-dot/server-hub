'use strict';
// Real-code scenarios of the model exam (Dec 17, owner: test new scenarios before removing a model).
// A one-line bug is planted in a Jarvis module that has its own test file; only bugs the test catches are kept. The
// model sees the code around the bug and the failing test output, then either returns the corrected lines ("repo") or
// a unified diff ("repodiff", the way coding agents apply changes). Jarvis's own test file grades the result.
// Everything runs in a throwaway copy with HOME set to a throwaway folder (the Dec 16 lesson).
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const OPS=[[/===/,'!=='],[/!==/,'==='],[/&&/,'||'],[/\|\|/,'&&'],[/<=/,'<'],[/>=/,'>'],[/\.some\(/,'.every('],
  [/\bMath\.max\(/,'Math.min('],[/\bMath\.min\(/,'Math.max('],[/\+\s*1\b/,'- 1'],[/\btrue\b/,'false']];
const SKIP=/^\s*(?:\/\/|\*|\/\*)|require\(|^\s*['"`]|console\./;

const hash=s=>require('node:crypto').createHash('sha1').update(s).digest('hex');
function workspace(srcDir){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'exam-repo-')),dir=path.join(root,'jarvis-bot'),home=path.join(root,'home');
  fs.mkdirSync(home);
  fs.cpSync(srcDir,dir,{recursive:true,filter:s=>!/node_modules/.test(path.relative(srcDir,s))});
  // A hub checkout has no node_modules; `exam` passes the installed bot's (EXAM_NODE_MODULES).
  const nm=fs.existsSync(path.join(srcDir,'node_modules'))?path.join(srcDir,'node_modules'):process.env.EXAM_NODE_MODULES||'';
  if(nm&&fs.existsSync(nm))fs.symlinkSync(fs.realpathSync(nm),path.join(dir,'node_modules'));
  return {root,dir,home};
}
function runTest(ws,testFile,timeout=60000){
  const env={...process.env,HOME:ws.home};delete env.NODE_TEST_CONTEXT;delete env.JARVIS_TEST_HOME;
  const r=spawnSync(process.execPath,['--test',testFile],{cwd:ws.dir,encoding:'utf8',timeout,maxBuffer:8<<20,env});
  return {ok:r.status===0,out:(r.stdout||'')+(r.stderr||''),timedOut:r.error?.code==='ETIMEDOUT'};
}
function failureText(out){
  const lines=out.split('\n'),keep=[];
  for(let i=0;i<lines.length&&keep.length<24;i++)
    if(/^not ok|error:|expected|actual|AssertionError|TypeError|ReferenceError|\+ actual|- expected/.test(lines[i].trim()))keep.push(lines[i].trimEnd().slice(0,200));
  return keep.join('\n');
}
// Build up to count cases, at most perModule from one module, deterministic for a given tree.
function buildCases(srcDir,{count=15,perModule=2,log=()=>{}}={}){
  const ws=workspace(srcDir),cases=[];
  try{
    const modules=fs.readdirSync(ws.dir).filter(f=>f.endsWith('.js')&&!/^exam|model-exam|review-eval/.test(f)&&
      fs.existsSync(path.join(ws.dir,'test',f.replace(/\.js$/,'.test.js'))))
      // A scrambled but repeatable order, so cases come from all over Jarvis rather than the start of the alphabet.
      .sort((a,b)=>hash(a).localeCompare(hash(b)));
    for(const file of modules){
      if(cases.length>=count)break;
      const test='test/'+file.replace(/\.js$/,'.test.js'),full=path.join(ws.dir,file),orig=fs.readFileSync(full,'utf8');
      const t0=Date.now(),base=runTest(ws,test,30000);
      if(!base.ok||Date.now()-t0>20000){log('skip '+file+(base.ok?' (slow)':' (fails before any change)'));continue;}
      const lines=orig.split('\n'),cands=[];
      lines.forEach((l,i)=>{if(l.length>220||SKIP.test(l))return;const op=OPS.find(([re])=>re.test(l));if(op)cands.push({i,to:l.replace(op[0],op[1])});});
      const step=Math.max(1,Math.floor(cands.length/6));let found=0;
      for(let k=0;k<cands.length&&found<perModule&&cases.length<count;k+=step){
        const c=cands[k],mut=[...lines];mut[c.i]=c.to;
        fs.writeFileSync(full,mut.join('\n'));
        const r=runTest(ws,test);
        fs.writeFileSync(full,orig);
        if(r.ok||r.timedOut)continue;
        const from=Math.max(0,c.i-20),to=Math.min(lines.length,c.i+21);
        cases.push({id:file.replace(/\.js$/,'')+':'+(c.i+1),file,test,line:c.i+1,from:from+1,to,mutated:mut.join('\n'),
          excerpt:mut.slice(from,to).join('\n'),failure:failureText(r.out)});
        found++;log('case '+file+':'+(c.i+1));
      }
    }
  }finally{fs.rmSync(ws.root,{recursive:true,force:true});}
  return cases;
}
function prompt(c,mode){
  const head='Jarvis\'s test file '+c.test+' fails after a change to jarvis-bot/'+c.file+'. The bug is in lines '+c.from+'-'+c.to+':\n```js\n'+c.excerpt+'\n```\nFailing test output:\n```\n'+c.failure+'\n```\n';
  return mode==='diff'
    ?head+'Reply with only a unified diff that fixes the bug, in one ```diff code block, with headers "--- a/jarvis-bot/'+c.file+'" and "+++ b/jarvis-bot/'+c.file+'" and correct @@ line numbers.'
    :head+'Reply with only the corrected lines '+c.from+'-'+c.to+' in one ```js code block: the same lines with the bug fixed, nothing else.';
}
function codeBlock(text,lang){
  let t=String(text||'').replace(/<think>[\s\S]*?<\/think>/g,'');
  if(t.includes('</think>'))t=t.slice(t.lastIndexOf('</think>')+8);
  const re=lang==='diff'?/```(?:diff|patch)?[^\n]*\n([\s\S]*?)```/g:/```(?:js|javascript)?[^\n]*\n([\s\S]*?)```/g;
  const blocks=[...t.matchAll(re)].map(m=>m[1]);
  return (blocks.length?blocks.at(-1):t).replace(/\n$/,'');
}
// Grade one answer: apply it to a fresh copy holding the planted bug and run the module's own test file.
function grade(srcDir,c,answer,mode){
  const ws=workspace(srcDir);
  try{
    const full=path.join(ws.dir,c.file);
    fs.writeFileSync(full,c.mutated);
    if(mode==='diff'){
      const patch=codeBlock(answer,'diff');
      if(!/^@@/m.test(patch))return {ok:false,error:'no diff'};
      const p=spawnSync('patch',['-p1','--fuzz=2','--no-backup-if-mismatch','--batch','-d',ws.root],{input:patch.endsWith('\n')?patch:patch+'\n',encoding:'utf8',timeout:20000});
      if(p.status!==0)return {ok:false,error:'patch did not apply'};
    }else{
      const lines=c.mutated.split('\n'),fixed=codeBlock(answer,'js').split('\n');
      lines.splice(c.from-1,c.to-c.from+1,...fixed);
      fs.writeFileSync(full,lines.join('\n'));
    }
    const r=runTest(ws,c.test);
    return {ok:r.ok,error:r.ok?undefined:r.timedOut?'tests timed out':'tests still fail'};
  }finally{fs.rmSync(ws.root,{recursive:true,force:true});}
}
module.exports={buildCases,prompt,grade,codeBlock,workspace,runTest,OPS};
