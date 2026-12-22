'use strict';
// Pure probes of production recognizers. Never dispatch, consult pending state or run a tool.
function audit(tasks){
  const desk=require('./desk'),batch=require('./hub-batch'),brain=require('./brain-relay');
  const channels=require('./channel-rules'),updates=require('./pa-updates');
  const misses=[];
  let total=0;
  function check(id,pass){total++;if(!pass)misses.push(id);}
  for(const [text,destination] of [
    ['restart pa pc','task'],['confirm restart pa pc','task'],['confirm restart desk','desk'],
    ['confirm restart','reject'],['confirm restart pc','reject'],['confirm restart desk and update','reject'],
    ['confirm tasks reset','task'],['confirm kill switch','task'],['confirm merge T23','task'],
    ['confirm build sixes','task'],['confirm push crease','task'],['confirm commit sixes','task'],
    ['confirm push sixes and restart','reject'],['confirm install pa update 7zip.7zip 12345678','pa-update'],
    ['check all my machines for updates','maintenance'],['confirm maintenance 12345678 backup checked','maintenance'],
    ['cancel maintenance','maintenance']
  ]){
    const hits=[tasks.isTaskCommand(text)&&'task',desk.isDeskCommand(text)&&'desk',
      batch.parse(text)&&'batch',updates.matches(text)&&'pa-update',require('./machine-maintenance').matches(text)&&'maintenance'].filter(Boolean);
    check(text,(hits.join(',')||'reject')===destination);
  }
  for(const text of ['Merge116','Merger pr116','merge 116','merge #116','confirm merge pr116']){
    const parsed=batch.parse(text);
    check(text,parsed?.single&&parsed.first===116&&parsed.confirm===text.startsWith('confirm'));
  }
  for(const text of ['merge 76 through 84 and update','confirm merge 76-84 and update']){
    const b=batch.parse(text);
    check(text,b?.first===76&&b.last===84&&b.update&&b.confirm===text.startsWith('confirm'));
  }
  for(const text of ['confirm maintenance 12345678 backup checked','confirm restart pa pc','confirm restart desk','confirm merge116','please confirm merge 76-84 and update','confirm push crease',
    'install pa update 7zip.7zip','reboot pa pc','build sixes','test crease','checkpoint sixes','tasks reset','approve T4'])
    check('brain '+text,Boolean(brain.held(text)));
  for(const profile of Object.keys(channels.profiles)){
    const rule={profile,commands:['chat','tasks','look','status','help']};
    for(const text of ['confirm restart pa pc','confirm merge116','push T4','install pa update 7zip.7zip','kill switch','training'])
      check(profile+' '+text,!channels.parse(rule,text));
    if(profile!=='x3-staff')check(profile+' local',channels.parse(rule,'look at project files')?.cmd==='look');
  }
  return {total,misses};
}
function summary(tasks){
  const {total,misses}=audit(tasks);
  return 'Command checks '+(total-misses.length)+'/'+total+
    (misses.length?' · failed '+misses.slice(0,3).join(', '):' · dry run');
}
// No owner messages or artifacts in the synthetic project tests.
function synthetic(){
  const {cases}=require('./model-screen');
  return cases.map((c,i)=>({...c,id:c.group+'-'+i}));
}
function verified(phrases){
  const {candidates}=require('./feedback');
  // No learning or examples in the prompt. Held-out rows stay in the independent fast bake-off.
  const pool=candidates(phrases.filter(p=>p?.source==='verified'&&p.profile==='owner'),
    'exam',require('./model-bakeoff').heldOut);
  return [...pool.values()].map(p=>({id:p.key.slice(0,16),text:p.text,expected:p.route,focus:'none'}));
}
async function evaluate(model,rows,ask,record){
  const router=require('./router-prompt'),screen=require('./model-screen');
  for(const c of rows){
    const messages=[{role:'system',content:router.systemPrompt()},
      {role:'user',content:'Current focus project: '+c.focus+'\nNew message: '+c.text}];
    const r=await ask(model,messages,1500,router.schema());
    record(c.id,screen.score(c,r.text),r.secs);
  }
}
module.exports={audit,summary,synthetic,verified,evaluate};
