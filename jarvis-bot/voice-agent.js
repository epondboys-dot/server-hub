'use strict';
// Dec 16 (owner): the voice agent. It keeps hearing (Whisper) and speaking (Kokoro) loaded in workers, checks them
// end to end by speaking a known sentence and hearing it back, watches real use, and repairs itself: first it restarts
// the workers, then (at most once a day per engine) it reruns the pinned setup script. It posts in HQ only when voice
// breaks or recovers. `voice check` in HQ shows the same report on demand.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFile}=require('node:child_process');
const worker=require('./voice-worker');

const HOUR=3600000,DAY=24*HOUR;
const PHRASE='Jarvis voice check.';
const ENGINES={
  hearing:{label:'Hearing (Whisper)',python:'hub/mlx/voice/bin/python',script:'voice-transcribe.py',setup:'setup-voice.sh',
    ready:home=>fs.existsSync(path.join(home,'hub/mlx/models/whisper-small'))},
  speaking:{label:'Speaking (Kokoro)',python:'hub/mlx/speech/bin/python',script:'voice-speak.py',setup:'setup-speech.sh',
    ready:home=>fs.existsSync(path.join(home,'hub/mlx/models/kokoro-82m/config.json'))},
};
const seconds=ms=>ms==null?'?':(ms/1000).toFixed(ms<10000?1:0)+' s';
const ago=(ms,now)=>{const m=Math.round((now-ms)/60000);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' h ago';};

function create({home=os.homedir(),enabled=process.platform==='darwin'&&process.env.VOICE_WORKER!=='off',
  makeWorker=worker.create,run=execFile,now=Date.now,repo=path.join(home,'projects/server-hub')}={}){
  const env={...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',PYTHONUNBUFFERED:'1',
    PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'};
  const workers={};
  const events=[];
  const state={status:'unknown',last:null,lastWatch:null,installs:{},repairing:null};

  function usable(kind){
    const e=ENGINES[kind];
    return enabled&&fs.existsSync(path.join(home,e.python))&&e.ready(home);
  }
  function get(kind){
    if(!usable(kind))return null;
    return workers[kind]||=makeWorker({name:kind==='hearing'?'the hearing worker':'the speaking worker',
      command:path.join(home,ENGINES[kind].python),args:[path.join(__dirname,ENGINES[kind].script),'--serve'],env});
  }
  function record(kind,ok,ms,via,error){
    events.push({at:now(),kind,ok,ms,via,error:error?String(error).slice(0,160):undefined});
    if(events.length>200)events.splice(0,events.length-200);
  }

  async function hear(audio,{limit=300,signal}={}){
    const w=get('hearing');
    if(!w)throw Error('hearing worker unavailable');
    const started=now();
    try{
      const answer=await w.request({audio:Buffer.from(audio).toString('base64'),limit},{timeout:30000+limit*1000,signal});
      record('hear',true,now()-started,'worker');
      return String(answer.text||'');
    }catch(error){if(!signal?.aborted)record('hear',false,now()-started,'worker',error.message);throw error;}
  }
  async function speak(text,voice,{signal}={}){
    const w=get('speaking');
    if(!w)throw Error('speaking worker unavailable');
    const started=now();
    try{
      const answer=await w.request({text,voice},{timeout:60000,signal});
      const wav=Buffer.from(String(answer.wav||''),'base64');
      if(wav.length<1000)throw Error('No audio');
      record('speak',true,now()-started,'worker');
      return wav;
    }catch(error){if(!signal?.aborted)record('speak',false,now()-started,'worker',error.message);throw error;}
  }
  function warm(){for(const kind of Object.keys(ENGINES))get(kind)?.start().catch(()=>{});}
  function restart(){for(const w of Object.values(workers))w.stop('restarted by the voice agent');}

  // Speak a known sentence with Jarvis's voice, then hear it back.
  async function check({speech=require('./speech'),notes=require('./voice-notes')}={}){
    const result={at:now(),ok:false,speaking:{ok:false},hearing:{ok:false}};
    let audio;
    const t0=now();
    try{
      const out=await speech.render(PHRASE);
      audio=out.audio;
      result.speaking={ok:out.engine==='kokoro',engine:out.engine,ms:now()-t0,
        ...(out.engine==='kokoro'?{}:{error:ENGINES.speaking.ready(home)?'Kokoro failed, so the Mac voice answered':'Kokoro is not installed'})};
    }catch(error){result.speaking={ok:false,ms:now()-t0,error:error.message};}
    if(audio){
      const t1=now();
      try{
        const text=String(await notes.transcribeBuffer(audio,{raw:true,seconds:15})||'').trim();
        result.hearing={ok:/voice\s*-?\s*check/i.test(text),text,ms:now()-t1,...(/voice\s*-?\s*check/i.test(text)?{}:{error:'heard “'+text.slice(0,60)+'”'})};
      }catch(error){result.hearing={ok:false,ms:now()-t1,error:error.message};}
    }else result.hearing={ok:false,error:'not tested (no audio to hear)'};
    result.ok=result.speaking.ok&&result.hearing.ok;
    state.last=result;
    return result;
  }

  function setup(kind){
    const script=path.join(repo,'jarvis-mlx',ENGINES[kind].setup);
    if(!fs.existsSync(script))return Promise.resolve({ok:false,error:'setup script not found'});
    return new Promise(resolve=>run('/bin/bash',[script],{timeout:20*60000,killSignal:'SIGKILL',maxBuffer:4*1024*1024,
      env:{...process.env,PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}},
      (error,stdout,stderr)=>resolve(error?{ok:false,error:worker.lastLine(stderr)||'setup failed'}:{ok:true})));
  }

  // Restart first; reinstall a still-broken engine from its pinned setup script at most once a day.
  async function repair({reinstall=true,deps}={}){
    if(state.repairing)return state.repairing;
    state.repairing=(async()=>{
      const steps=[];
      restart();steps.push('restarted the voice workers');
      let result=await check(deps);
      if(!result.ok&&reinstall){
        for(const kind of ['speaking','hearing']){
          if(result[kind].ok)continue;
          const last=state.installs[kind];
          if(last!==undefined&&now()-last<DAY){steps.push('skipped reinstalling '+ENGINES[kind].label+' (already tried in the last day)');continue;}
          state.installs[kind]=now();
          const out=await setup(kind);
          steps.push(out.ok?'reinstalled the pinned '+ENGINES[kind].label+' setup':'tried to reinstall '+ENGINES[kind].label+': '+out.error);
        }
        restart();
        result=await check(deps);
      }
      return {fixed:result.ok,steps,result};
    })();
    try{return await state.repairing;}finally{state.repairing=null;}
  }

  // Called from the 10-minute health loop; runs a check at most hourly and posts only on changes.
  async function watch({post,deps,force=false}={}){
    if(!enabled||!force&&state.lastWatch!==null&&now()-state.lastWatch<HOUR)return null;
    state.lastWatch=now();
    let result=await check(deps);
    if(result.ok){
      if(state.status==='broken')await post?.('🎙️ **Voice agent:** voice is working again.\n'+lines(result).join('\n'));
      state.status='ok';
      return result;
    }
    const fix=await repair({deps});
    result=fix.result;
    const was=state.status;
    state.status=fix.fixed?'ok':'broken';
    if(fix.fixed)await post?.('🎙️ **Voice agent:** voice broke, so I '+fix.steps.join(', then ')+'. Working again.\n'+lines(result).join('\n'));
    else if(was!=='broken')await post?.('🎙️ **Voice agent:** voice is broken. I '+fix.steps.join(', then ')+', and it still fails.\n'+lines(result).join('\n')+
      '\nUntil it is fixed: spoken replies use the Mac voice if Kokoro is down, and the brain mic and voice notes may fail. `voice check` to retry.');
    return result;
  }

  function lines(result){
    const out=[];
    const s=result.speaking,h=result.hearing;
    out.push('- '+ENGINES.speaking.label+': '+(s.ok?'working · '+seconds(s.ms):'**not working** · '+(s.error||'unknown')));
    out.push('- '+ENGINES.hearing.label+': '+(h.ok?'working · '+seconds(h.ms)+' · heard “'+String(h.text||'').slice(0,60)+'”':'**not working** · '+(h.error||'unknown')));
    return out;
  }
  function usage(){
    const since=now()-DAY,rows=events.filter(e=>e.at>=since);
    const part=(kind,one,many)=>{
      const r=rows.filter(e=>e.kind===kind);
      if(!r.length)return 'no '+many;
      const ok=r.filter(e=>e.ok),avg=ok.length?ok.reduce((n,e)=>n+e.ms,0)/ok.length:null;
      return r.length+' '+(r.length===1?one:many)+(avg!=null?' (avg '+seconds(avg)+')':'')+(r.length-ok.length?', '+(r.length-ok.length)+' failed':'');
    };
    return part('hear','transcription','transcriptions')+'; '+part('speak','spoken answer','spoken answers');
  }
  function workerLine(){
    return Object.keys(ENGINES).map(kind=>{
      const w=workers[kind]?.info();
      if(!enabled)return null;
      if(!usable(kind))return kind+' not installed';
      if(!w||w.state==='stopped')return kind+' not loaded yet';
      return kind+' '+(w.state==='ready'?'loaded '+ago(w.since,now()).replace(' ago',''):w.state)+' · '+w.served+' served';
    }).filter(Boolean).join('; ');
  }
  function report(result=state.last){
    const out=['🎙️ **Voice agent**'];
    if(result)out.push(...lines(result));
    else out.push('- No check yet. Send `voice check`.');
    if(enabled)out.push('- Workers: '+(workerLine()||'none'));
    else out.push('- Workers: off (`VOICE_WORKER=off` or not on the Mac); each request loads the model, about 10 s.');
    out.push('- Last 24 h: '+usage()+'.');
    if(result)out.push('-# Checked '+ago(result.at,now())+'. I check hourly, restart or reinstall voice myself, and post here only when it breaks or recovers.');
    return out.join('\n');
  }
  function snapshot(){
    const r=state.last;
    return {status:r?(r.ok?'ok':'broken'):'unknown',checked:r?.at||null,
      speaking:r?{ok:r.speaking.ok,ms:r.speaking.ms??null}:null,hearing:r?{ok:r.hearing.ok,ms:r.hearing.ms??null}:null,
      workers:enabled?workerLine():'off',usage:usage()};
  }
  return {hear,speak,record,warm,restart,check,repair,watch,report,snapshot,usable,
    hearing:()=>usable('hearing'),speaking:()=>usable('speaking'),_state:state,_events:events};
}

let shared=null;
module.exports={create,shared:()=>shared||=create(),setShared:agent=>{shared=agent;},PHRASE,ENGINES};
