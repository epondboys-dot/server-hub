'use strict';
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { mask } = require('./training');

const maxBytes = 12 * 1024 * 1024;
const pending = new Map();
function safeTranscript(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 1800 || mask(text) !== text || /\[masked\]|bridges|(?:^|[^a-z0-9])(?:x|ex)[\s-]*(?:3|three)(?:[^a-z0-9]|$)/i.test(text))
    throw Error('Voice note ineligible');
  return text;
}

async function download(audio) {
  const url = new URL(audio.url);
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com' || url.port || url.username || url.password || !url.pathname.startsWith('/attachments/') ||
      !Number.isSafeInteger(audio.size) || audio.size < 1 || audio.size > maxBytes) throw Error('Unsupported attachment');
  const res = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});
  if (!res.ok) throw Error('Download failed');
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > audio.size) throw Error('Attachment exceeds declared size');
    chunks.push(chunk);
  }
  if (size !== audio.size) throw Error('Incomplete attachment');
  return Buffer.concat(chunks);
}

async function transcribe(audio) {
  return transcribeBuffer(await download(audio));
}

async function transcribeBuffer(data,{signal,short=false}={}) {
  if(!Buffer.isBuffer(data)||!data.length||data.length>maxBytes)throw Error('Invalid audio');
  const python = path.join(os.homedir(),'hub/mlx/voice/bin/python');
  const output = await new Promise((resolve,reject)=>{
    const child = execFile(python,[path.join(__dirname,'voice-transcribe.py'),...(short?['--short']:[])], {
      signal,timeout:short?45000:180000,killSignal:'SIGKILL',maxBuffer:64000,
      env:{...process.env,HF_HUB_OFFLINE:'1',PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}
    },(err,out)=>err ? reject(Error('Transcription failed')) : resolve(out));
    child.stdin.on('error',()=>{});
    child.stdin.end(data);
  });
  return safeTranscript(JSON.parse(output).text);
}

function remember(key,id,text) {
  const entry={id,text:safeTranscript(text),until:Date.now()+10*60000};
  clearTimeout(pending.get(key)?.timer);
  pending.set(key,entry);
  entry.timer=setTimeout(()=>{if(pending.get(key)===entry)pending.delete(key);},10*60000);
  entry.timer.unref?.();
}
function take(key,id,consume=true) {
  const v=pending.get(key);
  if (!v || v.id!==id) return null;
  const expired=v.until<=Date.now();
  if (consume || expired){clearTimeout(v.timer);pending.delete(key);}
  if (expired)return null;
  return v.text;
}
module.exports = { transcribe, transcribeBuffer, safeTranscript, remember, take };
