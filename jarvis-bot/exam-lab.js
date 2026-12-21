'use strict';
// Disposable coding trials on synthetic integer policies. The model proposes one return line.
// Only normalized numeric bounds and allowlisted operators enter a fixed function template.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {predicate}=require('./build-practice');

const cases=[
  ['retry','Attempt numbers start at 1. Allow at most three attempts.',1,3,false,'n >= 0 && n < 3'],
  ['quiet','Mute at hours 2 through 6 inclusive.',2,6,false,'n >= 2 && n <= 7'],
  ['batch','Reject batches outside 1 through 12 inclusive.',1,12,true,'n < 1 && n > 12'],
  ['score','Flag scores below zero or above 100.',0,100,true,'n <= 0 || n >= 100'],
  ['archive','Keep ages from zero up to but excluding day 30.',0,29,false,'n < 30'],
  ['slots','Reserve slots strictly between 8 and 16.',9,15,false,'n >= 8 && n < 16'],
  ['video','Flag durations shorter than 15 or at least 61 seconds.',15,60,true,'n < 15 || n > 61'],
  ['limit','Only allow a batch of exactly five.',5,5,false,'n >= 5 || n <= 5'],
  ['version','Reject every version except 2.',2,2,true,'n < 2 || n >= 2'],
  ['offset','Accept offsets 0 through 255 inclusive.',0,255,false,'n > 0 && n < 256'],
  ['window','Alert before minute 30 and again starting at minute 45.',30,44,true,'n < 30 || n > 45'],
  ['page','Allow pages starting at 1 and ending before page 100.',1,99,false,'n > 1 && n <= 100']
].map(([id,spec,lo,hi,outside,bug])=>({id,spec,lo,hi,outside,bug}));

// Every integer in the declared domain is tested. The retry gets one failing
// example only. No generated source, test names, paths or commands are accepted.
function check(c,line){
  if(typeof line!=='string'||line.length>100)return {ok:false,issue:'format'};
  const p=predicate(line);
  if(!p||p.name!=='n')return {ok:false,issue:'format'};
  const bounds=p.bounds||[p];
  const ops=['<','<=','>','>='];
  if(bounds.some(b=>!ops.includes(b.op)||!Number.isSafeInteger(b.n))||
    (p.bounds&&!['&&','||'].includes(p.join)))return {ok:false,issue:'format'};
  const expression=bounds.map(b=>'n '+b.op+' '+b.n).join(' '+p.join+' ');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-lab-'));
  try{
    fs.writeFileSync(path.join(dir,'rule.cjs'),'module.exports = n => '+expression+';\n',{flag:'wx',mode:0o600});
    fs.writeFileSync(path.join(dir,'check.cjs'),[
      "const rule=require('./rule.cjs');",
      "const expected=JSON.parse(require('node:fs').readFileSync('answers.json','utf8'));",
      "process.stdout.write(JSON.stringify(expected.map((want,i)=>rule(i-32)===want)));"
    ].join('\n'),{flag:'wx',mode:0o600});
    const answers=Array.from({length:321},(_,i)=>((i-32>=c.lo&&i-32<=c.hi)!==c.outside));
    fs.writeFileSync(path.join(dir,'answers.json'),JSON.stringify(answers),{flag:'wx',mode:0o600});
    const r=spawnSync(process.execPath,['check.cjs'],{cwd:dir,encoding:'utf8',timeout:5000,maxBuffer:8192,
      env:{HOME:dir,USERPROFILE:dir,TMPDIR:dir,TEMP:dir,TMP:dir,SystemRoot:process.env.SystemRoot||''}});
    if(r.status!==0)throw Error('Lab runner unavailable');
    const passed=JSON.parse(r.stdout);
    if(!Array.isArray(passed)||passed.length!==answers.length||passed.some(b=>typeof b!=='boolean'))throw Error('Lab result unavailable');
    const i=passed.indexOf(false);
    return {ok:i===-1,issue:i===-1?null:'behavior',hint:i<0?'':('At n = '+(i-32)+' the expected result is '+answers[i]+'.')};
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

const schema={type:'object',additionalProperties:false,required:['line'],properties:{line:{type:'string',maxLength:100}}};
async function evaluate(model,ask,record){
  let invalid=0,recovered=0;
  for(const c of cases){
    const prompt='Repair this JavaScript function for integer inputs from -32 through 288. '+c.spec+
      '\nfunction rule(n){ return '+c.bug+'; }\nReply as JSON with only "line": a return statement ending in a semicolon. Compare n with unsigned integer constants using < <= > >=. Use one comparison or one lower and one upper comparison joined by && or ||. No parentheses.';
    let seconds=0;
    async function attempt(feedback=''){
      const r=await ask(model,[{role:'user',content:prompt+feedback}],4096,schema);
      seconds+=r.secs;
      let obj;
      try{obj=JSON.parse(r.text);}catch{}
      const result=check(c,obj&&Object.keys(obj).length===1?obj.line:null);
      if(result.issue==='format')invalid++;
      return {result,line:obj?.line};
    }
    const first=await attempt();
    record('lab-first',model,c.id,first.result.ok,seconds);
    let ok=first.result.ok;
    if(!ok){
      const feedback=first.result.hint?'Previous line: '+first.line+' '+first.result.hint:'The answer was incomplete or outside the required syntax.';
      ok=(await attempt('\n'+feedback+' Try again.')).result.ok;
      if(ok)recovered++;
    }
    record('lab-final',model,c.id,ok,seconds);
    console.log(model,'lab',c.id,ok?'ok':'miss');
  }
  return {invalid,recovered};
}
module.exports={cases,check,evaluate};
