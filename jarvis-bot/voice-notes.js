'use strict';
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { mask } = require('./training');

const maxBytes = 12 * 1024 * 1024;
const pending = new Map();
function safeTranscript(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 1800 || mask(text) !== text || /\[masked\]|bridges|(?:^|[^a-z0-9])x3(?:[^a-z0-9]|$)/i.test(text))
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
  const python = path.join(os.homedir(),'hub/mlx/voice/bin/python');
  const data = await download(audio);
  const output = await new Promise((resolve,reject)=>{
    const child = execFile(python,[path.join(__dirname,'voice-transcribe.py')], {
      timeout:180000,killSignal:'SIGKILL',maxBuffer:64000,
      env:{...process.env,HF_HUB_OFFLINE:'1',PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin'}
    },(err,out)=>err ? reject(Error('Transcription failed')) : resolve(out));
    child.stdin.on('error',()=>{});
    child.stdin.end(data);
  });
  return safeTranscript(JSON.parse(output).text);
}

function remember(key,id,text) {
  for (const [k,v] of pending) if (v.until < Date.now()) pending.delete(k);
  pending.set(key,{id,text:safeTranscript(text),until:Date.now()+10*60000});
}
function take(key,id,consume=true) {
  const v=pending.get(key);
  if (!v || v.until<Date.now() || v.id!==id) return null;
  if (consume) pending.delete(key);
  return v.text;
}
module.exports = { transcribe, safeTranscript, remember, take };
