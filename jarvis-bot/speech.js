'use strict';
// Dec 15 (owner): spoken replies. Kokoro-82M runs locally on the Mac (MLX) once jarvis-mlx/setup-speech.sh has run;
// until then the Mac's built-in British voice is used. Audio is written to a buffer, never played on the Mac.
const {execFile}=require('node:child_process');
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path');

const VOICES={
  george:'bm_george',lewis:'bm_lewis',daniel:'bm_daniel',fable:'bm_fable',
  emma:'bf_emma',isabella:'bf_isabella',alice:'bf_alice',lily:'bf_lily',
  michael:'am_michael',adam:'am_adam',eric:'am_eric',liam:'am_liam',onyx:'am_onyx',
  heart:'af_heart',bella:'af_bella',nicole:'af_nicole',sarah:'af_sarah',sky:'af_sky'
};
const DEFAULT_VOICE='bm_george';
const MAC_VOICE={bm:'Daniel',bf:'Serena',am:'Fred',af:'Samantha'};

function voiceId(name){
  const v=String(name||'').trim().toLowerCase();
  if(Object.values(VOICES).includes(v))return v;
  return VOICES[v]||null;
}

// Speak prose, not markup: drop code, links and formatting, then keep the first sentences up to about 600 characters.
function spokenText(text,limit=600){
  let s=String(text||'')
    .replace(/```[\s\S]*?```/g,' ')
    .replace(/`([^`]*)`/g,'$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g,' ')
    .replace(/\[([^\]]+)\]\((?:https?:|mailto:)[^)]*\)/g,'$1')
    .replace(/<?https?:\/\/\S+>?/g,'a link')
    .replace(/<[@#][!&]?\d+>/g,'')
    .replace(/<t:\d+(?::[a-zA-Z])?>/g,'')
    .replace(/^\s{0,3}#{1,6}\s*/gm,'')
    .replace(/^\s*[-*•]\s+/gm,'')
    .replace(/\*\*|__|~~|\*|_(?=\w)|(?<=\w)_/g,'')
    .replace(/[\[\]{}<>|\\]/g,' ')
    .replace(/[\x00-\x1f\x7f]+/g,' ')
    .replace(/\s+/g,' ').trim();
  if(s.length<=limit)return s;
  const cut=s.slice(0,limit);
  const end=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('? '),cut.lastIndexOf('! '));
  return (end>limit*0.4?cut.slice(0,end+1):cut.replace(/\s+\S*$/,'')+'…').trim();
}

function run(file,args,{input,signal,timeout,encoding='buffer',env}={}){
  return new Promise((resolve,reject)=>{
    const child=execFile(file,args,{signal,timeout,killSignal:'SIGKILL',encoding,maxBuffer:16*1024*1024,
      env:env||{...process.env,PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}},
      (err,stdout)=>err?reject(Error('Speech failed')):resolve(stdout));
    child.stdin?.on('error',()=>{});
    if(input!==undefined)child.stdin.end(input);else child.stdin?.end();
  });
}

function kokoroReady(home=os.homedir()){
  const python=path.join(home,'hub/mlx/speech/bin/python'),model=path.join(home,'hub/mlx/models/kokoro-82m');
  return fs.existsSync(python)&&fs.existsSync(path.join(model,'config.json'))?{python,model}:null;
}

function engine(home=os.homedir()){return kokoroReady(home)?'kokoro':'mac';}

async function toMp3(input,args,{signal,exec}){
  return exec('/opt/homebrew/bin/ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe',...args,
    '-t','90','-ac','1','-ar','24000','-b:a','64k','-f','mp3','pipe:1'],{input,signal,timeout:20000});
}

// Returns the MP3 and which engine made it ('kokoro' or 'mac'), so the voice agent can tell a fallback from a success.
async function render(text,{voice=process.env.JARVIS_VOICE,home=os.homedir(),signal,exec=run,agent}={}){
  const words=spokenText(text);
  if(!words)throw Error('Nothing to say');
  const id=voiceId(voice)||DEFAULT_VOICE;
  const kokoro=kokoroReady(home);
  // Dec 16: the voice agent's worker keeps Kokoro loaded; the one-shot script is the fallback.
  agent??=exec===run&&home===os.homedir()?require('./voice-agent').shared():null;
  let mp3;
  if(kokoro){
    let wav=null;
    if(agent?.speaking()){
      try{wav=await agent.speak(words,id,{signal});}catch(e){if(signal?.aborted)throw e;}
    }
    try{
      const started=Date.now();
      if(!wav){
        wav=await exec(kokoro.python,[path.join(__dirname,'voice-speak.py'),id],{input:words,signal,timeout:60000,
          env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}})
          .catch(e=>{if(!signal?.aborted)agent?.record('speak',false,Date.now()-started,'one-shot',e.message);throw e;});
        if(Buffer.isBuffer(wav)&&wav.length>=1000)agent?.record('speak',true,Date.now()-started,'one-shot');
      }
      if(!Buffer.isBuffer(wav)||wav.length<1000)throw Error('No audio');
      mp3=await toMp3(wav,['-i','pipe:0'],{signal,exec});
      if(Buffer.isBuffer(mp3)&&mp3.length>=256)return {audio:mp3,engine:'kokoro'};
    }catch(e){if(signal?.aborted)throw e;mp3=null;}
  }
  if(!mp3){
    // The Mac's say command reads embedded [[commands]]; spokenText already removed brackets.
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'jarvis-speech-'));
    try{
      const input=path.join(dir,'reply.txt'),aiff=path.join(dir,'reply.aiff');
      await fsp.writeFile(input,words,{mode:0o600,flag:'wx'});
      try{await exec('/usr/bin/say',['-v',MAC_VOICE[id.slice(0,2)]||'Daniel','-o',aiff,'-f',input],{signal,timeout:30000});}
      catch(e){if(signal?.aborted)throw e;await exec('/usr/bin/say',['-o',aiff,'-f',input],{signal,timeout:30000});}
      mp3=await toMp3(undefined,['-i',aiff],{signal,exec});
    }finally{await fsp.rm(dir,{recursive:true,force:true});}
  }
  if(!Buffer.isBuffer(mp3)||mp3.length<256)throw Error('No audio');
  return {audio:mp3,engine:'mac'};
}
async function synthesize(text,options){return (await render(text,options)).audio;}
module.exports={synthesize,render,spokenText,voiceId,engine,VOICES,DEFAULT_VOICE};
