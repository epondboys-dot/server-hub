'use strict';
// Dec 15 (owner): Jarvis can answer out loud in owner HQ and owner DMs. "voice on" speaks each conversational reply,
// "say that" speaks the last one, and a reply to a voice note ("use voice <id>") is spoken once even when voice is off.
// Audio is an MP3 attachment made on the Mac (see speech.js); nothing plays on the Mac's speakers.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const speech=require('./speech');

const ON=/^(?:voice|spoken replies|speech) on$|^(?:talk to me|speak to me|turn on (?:your )?voice|use your voice)$/;
const OFF=/^(?:voice|spoken replies|speech) off$|^(?:stop talking|turn off (?:your )?voice|text only)$/;
const SAY=/^(?:say|read|speak) (?:that|it|this|the last (?:one|answer|reply))(?: again| out loud| aloud| to me)*$/;

function create({file=path.join(os.homedir(),'hub/voice-replies.json'),synthesize=speech.synthesize,attach,quietMs=2500}={}){
  const state={on:false,voice:speech.DEFAULT_VOICE};
  try{
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    if(typeof saved.on==='boolean')state.on=saved.on;
    if(speech.voiceId(saved.voice))state.voice=speech.voiceId(saved.voice);
  }catch{/* first run: voice off */}
  function save(){
    try{
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      const tmp=file+'.'+process.pid+'.tmp';
      fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600});
      fs.renameSync(tmp,file);
    }catch{/* the setting still applies until restart */}
  }
  const last=new Map(),pending=new Map(),onceUntil=new Map();
  let busy=Promise.resolve();
  const name=()=>Object.entries(speech.VOICES).find(([,id])=>id===state.voice)?.[0]||state.voice;
  const engine=()=>speech.engine()==='kokoro'?'the local Kokoro voice':'the Mac\'s built-in voice until `setup-speech.sh` runs';

  function speak(channel,text){
    busy=busy.then(async()=>{
      try{
        const audio=await synthesize(text,{voice:state.voice});
        await channel.send({files:[attach(audio,'jarvis-reply.mp3')],allowedMentions:{parse:[]}});
      }catch{/* text already delivered */}
    });
    return busy;
  }
  // Called after Jarvis sends a conversational reply. Waits for a short quiet gap, then speaks the latest reply.
  function after(channel,text){
    if(!text||!channel?.id)return;
    last.set(channel.id,text);
    const wanted=state.on||(onceUntil.get(channel.id)||0)>Date.now();
    if(!wanted)return;
    clearTimeout(pending.get(channel.id));
    const timer=setTimeout(()=>{
      pending.delete(channel.id);onceUntil.delete(channel.id);
      speak(channel,last.get(channel.id));
    },quietMs);
    timer.unref?.();
    pending.set(channel.id,timer);
  }
  function once(channelId,ms=3*60000){onceUntil.set(channelId,Date.now()+ms);}
  // Owner commands. Returns a reply, or null when the text is not a voice command.
  function command(text,channel){
    const t=String(text||'').trim().toLowerCase().replace(/[.!?]+$/,'').replace(/^(?:hey )?jarvis[, ]+/,'').replace(/^please /,'');
    if(ON.test(t)){state.on=true;save();return 'Voice on. I\'ll answer out loud with '+name()+' ('+engine()+'). Say “voice off” to stop.';}
    if(OFF.test(t)){state.on=false;save();return 'Voice off. Say “say that” any time to hear my last answer.';}
    if(/^voice(?: status)?$/.test(t))return 'Voice is '+(state.on?'on':'off')+' · '+name()+' · '+engine()+'. Voices: '+Object.keys(speech.VOICES).join(', ')+'.';
    const pick=/^(?:voice|use (?:the )?voice) ([a-z_]+)$/.exec(t);
    if(pick){
      const id=speech.voiceId(pick[1]);
      if(!id)return 'I don\'t have that voice. Try: '+Object.keys(speech.VOICES).join(', ')+'.';
      state.voice=id;save();
      speak(channel,'This is '+name()+'. Voice '+(state.on?'replies are on.':'replies are off. Say voice on to hear every answer.'));
      return 'Voice set to '+name()+'.';
    }
    if(SAY.test(t)){
      const text=last.get(channel.id);
      if(!text)return 'Nothing to read yet in this chat.';
      speak(channel,text);
      return null;
    }
    return undefined;
  }
  return {command,after,once,speak,state:()=>({...state})};
}
module.exports={create,ON,OFF,SAY};
