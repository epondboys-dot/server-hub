'use strict';
// Runs one model-written function against hidden tests (model-exam.js). It is started with `node --permission`, so it
// cannot write files, start programs or workers, and the code runs in a vm context with no require, process or fetch.
// Arguments and results cross the boundary as JSON, so objects compare by value whatever their key order.
const vm=require('node:vm');
function canonical(v){
  if(Array.isArray(v))return v.map(canonical);
  if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));
  return v;
}
let input='';
process.stdin.on('data',d=>{input+=d;}).on('end',()=>{
  const {code,fn,tests}=JSON.parse(input);
  const ctx=vm.createContext({});
  try{
    vm.runInContext(String(code)+'\n;globalThis.__fn=(typeof '+fn+'==="function")?'+fn+':undefined;',ctx,{timeout:2000});
  }catch(e){process.stdout.write(JSON.stringify({error:'load: '+String(e?.message||e).slice(0,160)}));return;}
  if(typeof ctx.__fn!=='function'){process.stdout.write(JSON.stringify({error:'no function named '+fn}));return;}
  const results=tests.map(([args,want])=>{
    let got,threw=false;
    try{
      ctx.__args=JSON.stringify(args);
      const raw=vm.runInContext('JSON.stringify(__fn(...JSON.parse(__args)))',ctx,{timeout:1000});
      got=raw===undefined?undefined:JSON.parse(raw);
    }catch{threw=true;}
    const ok=want==='throws'?threw:!threw&&JSON.stringify(canonical(got))===JSON.stringify(canonical(want));
    return ok?1:0;
  });
  process.stdout.write(JSON.stringify({results}));
});
