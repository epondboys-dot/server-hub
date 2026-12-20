'use strict';
// Dec 16 (owner): "when I go into agents I want to see all the agents created and living on Jarvis, and the health of
// the agents, if they are doing correct work." One roster for the brain's Agents region: every agent, where it lives,
// a health badge and the evidence behind it. Health comes only from recorded outcomes (verified checks, the owner's
// correct/wrong ratings, failures), never from an agent's own description of its work.
const {verified}=require('./repair-evidence');
const {NAME_OF}=require('./project-catalog');

const DAY=864e5;
const JARVIS='Jarvis (Mac mini)',PA='PA PC (Windows)';
const REMOTE_REPOS=new Set(['lax-sixes','the-crease']);
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const pct=(a,b)=>b?Math.round(100*a/b)+'%':'—';

// healthy · watch · failing · unproven (work but nothing to judge yet) · idle (no work in the window)
function judge({runs=0,good=0,bad=0,lastTwoBad=false,min=3}){
  if(!runs)return 'idle';
  const judged=good+bad;
  if(!judged)return 'unproven';
  const rate=good/judged;
  if(judged>=min&&rate<0.4)return 'failing';
  if(rate<0.7||lastTwoBad)return 'watch';
  return judged>=2?'healthy':'unproven';
}
const finished=t=>Date.parse(t.finished||t.created||'');

function builders(tasks,usage,now){
  return ['claude','codex'].map(agent=>{
    const name=agent==='claude'?'Claude Code':'Codex';
    const rows=usage.filter(r=>r.agent===agent&&Date.parse(r.at)>now-14*DAY);
    const builds=tasks.filter(t=>t.kind==='plan'&&(t.doneBy||t.agent)===agent&&['done','failed'].includes(t.status)&&
      !t.empty&&finished(t)>now-14*DAY).sort((a,b)=>finished(a)-finished(b));
    const judged=builds.filter(t=>t.status==='failed'||t.workflow?.checks?.length);
    const good=judged.filter(verified),bad=judged.filter(t=>!verified(t));
    const first=good.filter(t=>!t.repair&&!t.checkResults?.some(c=>c.retry));
    const lastTwoBad=judged.length>=2&&judged.slice(-2).every(t=>!verified(t));
    const ms=rows.filter(r=>Number.isFinite(r.ms));
    const pa=rows.filter(r=>r.machine==='pa-pc').length;
    const kinds=['do','plan','look','review','think'].map(k=>[k,rows.filter(r=>r.kind===k).length]).filter(([,n])=>n);
    return {id:'builder-'+agent,name,group:'Builders',home:pa?JARVIS+' and the '+PA+' (Sixes, Crease)':JARVIS,
      health:judge({runs:rows.length+builds.length,good:good.length,bad:bad.length,lastTwoBad}),
      line:builds.length?plural(builds.length,'build')+' · '+good.length+' verified · '+first.length+' first try':plural(rows.length,'run')+' · no finished builds',
      detail:[
        'Paid coding agent ('+(agent==='claude'?'your Claude subscription':'your ChatGPT subscription')+'). Its workspace and tools run on '+JARVIS+'; the model thinks in '+(agent==='claude'?'Anthropic':'OpenAI')+'\'s cloud.',
        builds.length?'Last 14 days: '+plural(builds.length,'build')+', '+good.length+' verified by checks ('+pct(good.length,judged.length)+'), '+first.length+' on the first try, '+bad.length+' failed or unverified.':'No finished builds in 14 days.',
        kinds.length?'Runs: '+kinds.map(([k,n])=>plural(n,{do:'build',plan:'plan',look:'research question',review:'review',think:'thinking session'}[k])).join(', ')+(ms.length?' · average '+Math.round(ms.reduce((n,r)=>n+r.ms,0)/ms.length/60000)+' min':''):'',
      ].filter(Boolean),
      stats:{builds:builds.length,verified:good.length,first:first.length,failed:bad.length,runs:rows.length}};
  });
}

function localAI(usage,ratings,cfg,screen,now){
  const out=[];
  const model=cfg.OLLAMA_MODEL||'the local model';
  if(screen){
    const rate=screen.passed/screen.total;
    out.push({id:'local-router',name:'Router',group:'Local AI on Jarvis',home:JARVIS,
      health:screen.total<screen.cases?'unproven':rate>=0.85?'healthy':rate>=0.6?'watch':'failing',
      line:screen.passed+'/'+screen.total+' routing tests',
      detail:['Decides what each message means (question, work, live report) with '+model+' on '+JARVIS+'. Free and private.',
        'Synthetic routing screen: '+screen.passed+'/'+screen.total+' passed'+(screen.total<screen.cases?' (partial run)':'')+'. `bakeoff screen` reruns it; `bakeoff screen misses` explains failures.']});
  }else out.push({id:'local-router',name:'Router',group:'Local AI on Jarvis',home:JARVIS,health:'unproven',line:'No routing screen yet',
    detail:['Decides what each message means with '+model+' on '+JARVIS+'.','Send `bakeoff screen` in HQ to measure it.']});
  const look=usage.filter(r=>r.agent==='local'&&r.kind==='look'&&Date.parse(r.at)>now-14*DAY);
  const answered=look.filter(r=>r.outcome==='answered').length,errors=look.filter(r=>r.outcome==='error').length;
  const rated=Object.values(ratings).filter(r=>Date.parse(r.ratedAt)>now-30*DAY);
  const right=rated.filter(r=>r.rating==='correct').length,wrong=rated.filter(r=>r.rating==='wrong').length;
  out.push({id:'local-researcher',name:'Researcher',group:'Local AI on Jarvis',home:JARVIS,
    health:right+wrong?judge({runs:look.length||1,good:right,bad:wrong,min:2}):judge({runs:look.length,good:answered,bad:errors}),
    line:look.length?plural(look.length,'question')+' · '+answered+' answered locally':'No project questions in 14 days',
    detail:['Answers project questions with '+model+' before any paid agent. Hands off to Claude when unsure.',
      look.length?'Last 14 days: '+look.length+' questions, '+answered+' answered locally, '+(look.length-answered-errors)+' handed off, '+errors+' errors.':'',
      right+wrong?'Your ratings (30 days): '+right+' correct, '+wrong+' wrong.':'No ratings yet. Rate an answer with `local agent rate <id> correct|wrong <what you checked>`.'].filter(Boolean)});
  const prep=usage.filter(r=>r.agent==='local'&&r.kind==='prep'&&Date.parse(r.at)>now-14*DAY);
  const prepBad=prep.filter(r=>/fail|error|timeout|invalid/i.test(String(r.outcome||''))).length;
  out.push({id:'local-planner',name:'Planner',group:'Local AI on Jarvis',home:JARVIS,
    health:judge({runs:prep.length,good:prep.length-prepBad,bad:prepBad}),
    line:prep.length?plural(prep.length,'plan')+' prepared':'No plans prepared in 14 days',
    detail:['Prepares file lists and checklists for builds with '+(cfg.OLLAMA_AGENT_MODEL||model)+', so paid agents start with context.',
      prep.length?'Last 14 days: '+prep.length+' preparations, '+prepBad+' failed.':''].filter(Boolean)});
  return out;
}

function helpers(profiles,usage,ratings,now){
  return profiles.filter(p=>p&&typeof p.name==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(p.name)&&NAME_OF[p.repo]).map(p=>{
    const key=NAME_OF[p.repo];
    const uses=usage.filter(r=>r.specialist===p.name&&r.repo===p.repo&&Date.parse(r.at)>now-60*DAY);
    const rated=Object.values(ratings).filter(r=>r.specialist===p.name&&r.repo===p.repo);
    const right=rated.filter(r=>r.rating==='correct').length,wrong=rated.filter(r=>r.rating==='wrong').length;
    return {id:'helper-'+key+'-'+p.name,name:p.name,group:'Research helpers',project:key,home:JARVIS,
      health:right+wrong?judge({runs:uses.length||1,good:right,bad:wrong,min:2}):uses.length?'unproven':'idle',
      line:key+' · '+(p.generated?'made automatically':'made by you')+' · '+plural(uses.length,'use'),
      detail:[String(p.job||'').slice(0,240),
        'Read-only research profile for '+key+', stored and run on '+JARVIS+' with the local model.',
        right+wrong?'Your ratings: '+right+' correct, '+wrong+' wrong.':'No ratings yet.',
        'Ask it: `local agent ask '+key+' '+p.name+' <question>`.'].filter(Boolean)};
  });
}

function roles(analysis){
  return (analysis||[]).flatMap(a=>(a.roles||[]).map(r=>({id:'role-'+a.key+'-'+r.name,name:r.name,group:'Specialist roles',project:a.key,home:JARVIS,
    health:r.uses?judge({runs:r.uses,good:r.success,bad:r.uses-r.success,min:2}):'unproven',
    line:a.key+' · '+r.success+'/'+r.uses+' verified after assignment',
    detail:['Guidance given to builders on '+a.key+' when '+(r.reason||'a matching failure')+' repeats'+(r.hits?' ('+r.hits+' times in 14 days)':'')+'.',
      r.hits>=2 && r.recent?.length && 'Recent evidence: '+r.recent.join(', '),
      r.unmeasured && r.unmeasured+' assignments without a usable target check.',
      r.rethink && 'The same failure repeated after two assignments. Try a different hypothesis.',
      String(r.guide||'')].filter(Boolean)})));
}

function services({voice,autopilot,tasks,now}){
  const out=[];
  if(voice){
    out.push({id:'service-voice',name:'Voice agent',group:'Service agents',home:JARVIS,
      health:voice.status==='ok'?'healthy':voice.status==='broken'?'failing':'unproven',
      line:voice.status==='ok'?'Speaking and hearing work':voice.status==='broken'?'Voice is broken':'Not checked yet',
      detail:['Keeps Whisper (hearing) and Kokoro (Jarvis\'s voice) loaded, checks them hourly and repairs them. `voice check` in HQ.',
        voice.speaking?'Speaking: '+(voice.speaking.ok?'working':'not working')+(voice.speaking.ms!=null?' · '+(voice.speaking.ms/1000).toFixed(1)+' s':''):'',
        voice.hearing?'Hearing: '+(voice.hearing.ok?'working':'not working')+(voice.hearing.ms!=null?' · '+(voice.hearing.ms/1000).toFixed(1)+' s':''):'',
        voice.workers&&voice.workers!=='off'?'Models: '+voice.workers:'',voice.usage?'Last 24 h: '+voice.usage:''].filter(Boolean)});
  }
  const lines=String(autopilot||'').split('\n').filter(Boolean);
  out.push({id:'service-autopilot',name:'Autopilot',group:'Service agents',home:JARVIS,health:lines.length?'healthy':'idle',
    line:lines.length?plural(Math.max(0,lines.length-1),'goal')+' running':'Off',
    detail:['Works on goals you approve when Jarvis is idle, with daily limits. Plans still need your approval.',...lines.slice(0,6)]});
  const reviews=tasks.filter(t=>t.review&&Date.parse(t.review.at||t.finished||'')>now-14*DAY);
  const clear=reviews.filter(t=>t.review.result==='clear').length;
  out.push({id:'service-reviewer',name:'Reviewer',group:'Service agents',home:JARVIS,
    health:reviews.length?'healthy':'idle',line:reviews.length?plural(reviews.length,'review')+' · '+clear+' clear':'No reviews in 14 days',
    detail:['After checks pass, the other paid agent reviews the change (Claude reviews Codex and the reverse). A clear review still needs your merge.',
      reviews.length?'Last 14 days: '+reviews.length+' reviews, '+clear+' clear, '+(reviews.length-clear)+' with concerns or missing.':''].filter(Boolean)});
  return out;
}

const ORDER=['Builders','Local AI on Jarvis','Research helpers','Specialist roles','Service agents'];
function roster({tasks=[],usage=[],profiles=[],ratings={},analysis=[],voice=null,autopilot=null,screen=null,cfg={},now=Date.now()}={}){
  const owned=tasks.filter(t=>!t.profile||t.profile==='owner');
  const list=[...builders(owned,usage,now),...localAI(usage,ratings,cfg,screen,now),...helpers(profiles,usage,ratings,now),
    ...roles(analysis),...services({voice,autopilot,tasks:owned,now})].slice(0,60);
  const count=h=>list.filter(a=>a.health===h).length;
  return {groups:ORDER,agents:list,summary:{total:list.length,healthy:count('healthy'),watch:count('watch'),failing:count('failing'),
    unproven:count('unproven'),idle:count('idle'),remote:list.some(a=>a.home.includes(PA))}};
}

module.exports={roster,judge,JARVIS,PA,REMOTE_REPOS};
