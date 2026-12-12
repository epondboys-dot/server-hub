'use strict';
// Synthetic inputs only. Never run generated code, inspect the inbox or rebuild the knowledge index.
const {crc32,deflateSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const {SYSTEM}=require('./vision');
const watch=require('./model-watch');
const retrieval=[
  ['Rewind uses a WebKit browser to verify navigation.','Which browser checks the arcade menus?'],
  ['The optional Firefox runner downloads its missing binary on approval.','How is the extra browser installed?'],
  ['The gym booking calendar displays session times in Eastern time.','Which timezone should I use for workout slots?'],
  ['The gym assistant rejects duplicate reservations for the same slot.','Can I book the same workout twice?'],
  ['The founders review proposed application branches on GitHub.','Who reviews nonprofit code changes?'],
  ['The founders mailbox allows drafts only. A person sends each email.','Does the shared inbox send messages automatically?'],
  ['The game editor compiles a Windows development build on the PA PC.','Where does the lacrosse game compile?'],
  ['The highlights engine trims video clips around goals.','How are scoring highlights cut?'],
  ['Paper trading fills are simulated orders without real money.','Are executed desk orders using cash?'],
  ['The local updater restores the previous bot after a failed startup.','What happens if a new version cannot launch?'],
  ['Voice messages are transcribed on the Mac using Whisper.','How does speech become text?'],
  ['An embedding index ranks relevant project documents by cosine similarity.','What determines document search ranking?']
];
const bugs=[
  ['const first = a => a[1]','first([4,8]) should return 4','a[0]','a[2]'],
  ['const ok = n => n > 18','18 is the minimum accepted age','n >= 18','n > 19'],
  ['const exists = x => !!x','Only null and undefined indicate missing values','x != null','Boolean(x)'],
  ['const fee = x => x || 5','Zero must stay zero, missing defaults to five','x ?? 5','x && 5'],
  ['const end = a => a[a.length]','Return the last item','a.at(-1)','a.at(0)'],
  ['const sum = a => a.reduce((x,y)=>x+y)','Empty arrays should total zero','a.reduce((x,y)=>x+y,0)','a.reduce((x,y)=>x+y,1)'],
  ['const sort = a => a.sort()','Order numbers from smallest to largest','a.sort((x,y)=>x-y)','a.sort((x,y)=>y-x)'],
  ['const has = (a,x) => a.indexOf(x)>0','Detect matches at any index','a.includes(x)','a.indexOf(x)>=1']
];
const digits=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
function uint(n){const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;}
function chunk(type,data){
  const payload=Buffer.concat([Buffer.from(type),data]);
  return Buffer.concat([uint(data.length),payload,uint(crc32(payload))]);
}
// High contrast numeric readouts with variable scale and polarity.
function panel(code,scale,dark) {
  const w=(code.length*4+3)*scale,h=9*scale;
  const pixels=Buffer.alloc((w+1)*h,dark?20:245);
  for(let y=0;y<h;y++)pixels[y*(w+1)]=0;
  for(let i=0;i<code.length;i++)for(let y=0;y<5*scale;y++)for(let x=0;x<3*scale;x++){
    const bits=Number(digits[code[i]][Math.floor(y/scale)]);
    if(bits & (4>>Math.floor(x/scale)))pixels[(y+2*scale)*(w+1)+1+(2+i*4)*scale+x]=dark?245:20;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(w),uint(h),Buffer.from([8,0,0,0,0])])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}
const codes=['0482','3967','1250','9704','621953','054718','839102','472861'];
function prompts(role){
  if(role==='vision')return codes.map((answer,i)=>({answer,group:i<4?'four digits':'six digits',
    messages:[{role:'system',content:SYSTEM},{role:'user',content:'Transcribe the number exactly. Only digits, including any leading zero.',images:[panel(answer,i%2?8:13,i%3===0)]}]}));
  return bugs.map(([code,goal,correct,wrong],i)=>{
    const first=[1,2,4,7].includes(i);
    return {answer:first?'A':'B',group:'repair choice',messages:[{role:'user',content:
      'Choose the expression to replace the JavaScript arrow function body. Reply only A or B.\n'+code+'\n'+goal+
      '\nA: '+(first?correct:wrong)+'\nB: '+(first?wrong:correct)}]};
  });
}
function rank(vectors){
  if(!Array.isArray(vectors)||vectors.length!==2*retrieval.length)throw Error('Missing vectors');
  const norm=vectors.map(v=>{
    if(!Array.isArray(v)||!v.length||v.length!==vectors[0].length||!v.every(Number.isFinite))throw Error('Invalid vector');
    const len=Math.sqrt(v.reduce((s,x)=>s+x*x,0));
    if(!len||!Number.isFinite(len))throw Error('Invalid length');
    return v.map(x=>x/len);
  });
  const docs=norm.slice(0,retrieval.length);
  return norm.slice(retrieval.length).map((q,i)=>{
    const values=docs.map(v=>v.reduce((s,x,j)=>s+x*q[j],0));
    // Conservative ties prevent a constant embedding from passing.
    return values.filter(x=>x>=values[i]).length;
  });
}
function format(record){
  return ['Synthetic '+record.role+' · '+record.at.slice(0,10)+' · screening only',
    ...record.rows.map(r=>[r.name+'@'+r.digest.slice(0,8),r.error?'incomplete':r.pass+'/'+r.total+' correct',
      r.top3!=null && r.top3+'/'+r.total+' top 3',r.ms+' ms',r.misses?.length && 'misses '+r.misses.join(', ')].filter(Boolean).join(' · ')),
    'No model or index changes.'].join('\n');
}
async function run({cfg,role,incumbent,explicit,dir,request,localTag,markUse}){
  const names=[...new Set([incumbent,...explicit].map(n=>n.includes(':')?n:n+':latest'))];
  if(names.length>4||!names.every(watch.valid))return 'Choose up to three installed local candidates.';
  const list=async()=> (await (await request(cfg,'tags')).json()).models;
  const installed=await list();
  const digest=(models,name)=>models.find(m=>m.name===name)?.digest?.replace(/^sha256:/,'');
  if(names.some(n=>!/^[a-f0-9]{64}$/.test(digest(installed,n))))return 'Missing installed model or revision. Check models first.';
  for(const name of names)await localTag(cfg,name);
  const inputs=role==='embeddings'?retrieval:prompts(role);
  const record={role,at:new Date().toISOString(),suite:createHash('sha256').update(JSON.stringify(inputs)).digest('hex'),rows:[]};
  for(const name of names){
    const start=performance.now(),row={name,digest:digest(installed,name),total:inputs.length,pass:0,misses:[]};
    try{
      if(role==='embeddings'){
        const input=[...inputs.map(r=>r[0]),...inputs.map(r=>r[1])];
        const {embeddings}=await (await request(cfg,'embed',{model:name,input},120000)).json();
        const ranks=rank(embeddings);
        row.pass=ranks.filter(n=>n===1).length;
        row.top3=ranks.filter(n=>n<=3).length;
      }else{
        for(const [i,c] of inputs.entries()){
          cfg.benchmarkSignal.throwIfAborted();
          const out=await (await request(cfg,'chat',{model:name,messages:c.messages,stream:false,think:false,
            options:{num_ctx:8192,num_predict:48,temperature:0}},120000)).json();
          if(out.error||out.done===false||!out.message?.content?.trim())throw Error('Incomplete answer');
          if(out.message.content.trim()===c.answer)row.pass++;
          else row.misses.push(i+1);
        }
      }
      if(digest(await list(),name)!==row.digest)throw Error('Revision changed');
      markUse(name);
    }catch{cfg.benchmarkSignal.throwIfAborted();row.error=true;delete row.top3;delete row.misses;}
    row.ms=Math.round(performance.now()-start);record.rows.push(row);
  }
  cfg.benchmarkSignal.throwIfAborted();
  watch.save(dir,'role-'+role+'.json',record);
  return format(record);
}
module.exports={run,rank,format,prompts,retrieval};
