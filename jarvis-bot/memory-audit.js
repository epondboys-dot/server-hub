'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const age = 90 * 86400000;
const size = n => n < 1024 ? n+' B' : n < 1048576 ? Math.ceil(n/1024)+' KiB' : (n/1048576).toFixed(1)+' MiB';

// Fixed roots only. Never open file contents or follow links. A partial count is a lower bound.
async function audit(home=os.homedir(),now=Date.now(),limit=25000,tasks=[]) {
  const root=path.join(home,'hub');
  const st=await fs.lstat(root);
  if (!st.isDirectory() || st.isSymbolicLink()) throw Error('Invalid hub directory');
  const groups=[
    ['Knowledge and feedback',['knowledge','training','phrases.json','reviewer','bakeoff','tasks','history.json','briefings']],
    ['Incoming attachments',['inbox']],
    ['Generated files',['outbox']],
    ['MLX models and tools',['mlx']],
    ['Usage and health',['usage.jsonl','health.jsonl']]
  ];
  const lines=['**Jarvis disk review** · read only, selected hub files'];
  const replaced=tasks.filter(t=>t.profile==='owner' && t.status==='superseded' && require('./training').mayLearn(t));
  lines.push('Superseded owner tasks: '+replaced.length+'. Kept in history, skipped as direct sources on the next knowledge refresh.');
  let partial=false;
  for (const [label,roots] of groups) {
    let bytes=0,old=0,count=0;
    const pending=roots.map(r=>path.join(root,r));
    while(pending.length && limit>0) {
      const file=pending.pop();
      limit--;
      try {
        const s=await fs.lstat(file);
        if (s.isSymbolicLink()) { partial=true; continue; }
        if (s.isDirectory()) {
          const dir=await fs.opendir(file);
          for await (const ent of dir) {
            if (pending.length>=limit) { partial=true; break; }
            pending.push(path.join(file,ent.name));
          }
        } else if (s.isFile()) {
          bytes+=s.size;
          if (now-s.mtimeMs>=age) {old+=s.size;count++;}
        }
      } catch(e) { if (e.code!=='ENOENT') partial=true; }
    }
    if (pending.length) {partial=true;break;}
    lines.push(label+': '+size(bytes)+(roots.length===1 && roots[0]!=='mlx' ? ' · '+count+(count===1?' file':' files')+' unchanged for 90+ days ('+size(old)+'), review only' : ''));
  }
  if (partial) lines.push('Partial scan: links, unreadable paths or scan limit.');
  lines.push('Keep learning records, tasks and models. Age does not prove a file is unused. Confirm originals and backups before removing media. Nothing deleted.',
    'Logical sizes exclude Ollama weights and project checkouts. Use models for installed weights and health for system memory.');
  return lines.join('\n');
}
module.exports={audit};
