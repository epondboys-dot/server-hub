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
  let partial=false,mediaPartial=false,mediaBytes=0,mediaFiles=0;
  const mlx={weights:0,other:0};
  for (const [label,roots] of groups) {
    let bytes=0,old=0,count=0,remaining=limit,links=0,errors=0,capped=false;
    const pending=roots.map(r=>path.join(root,r));
    while(pending.length && remaining>0) {
      const file=pending.pop();
      remaining--;
      try {
        const s=await fs.lstat(file);
        if (s.isSymbolicLink()) { links++; continue; }
        if (s.isDirectory()) {
          const dir=await fs.opendir(file);
          const children=[];
          for await (const ent of dir) {
            if (pending.length+children.length>=remaining) { capped=true; break; }
            children.push(path.join(file,ent.name));
          }
          // Stack order: inspect weights before traversing large Python environments.
          const priority=p=>({models:3,'schnell-q4':3,images:2,voice:-1,venv:-1}[path.basename(p)] ?? 0);
          if (roots[0]==='mlx') children.sort((a,b)=>priority(a)-priority(b));
          for (const child of children) pending.push(child);
        } else if (s.isFile()) {
          bytes+=s.size;
          if (roots[0]==='mlx') {
            const [first,second]=path.relative(path.join(root,'mlx'),file).split(path.sep);
            const weightDir=first==='models'||first==='images'&&second==='schnell-q4';
            mlx[weightDir?'weights':'other']+=s.size;
          }
          if (now-s.mtimeMs>=age) {old+=s.size;count++;}
        }
      } catch(e) { if (e.code!=='ENOENT' || !roots.includes(path.relative(root,file))) errors++; }
    }
    if (pending.length) capped=true;
    const reasons=[capped && 'entry limit',errors && errors+' unreadable',links && links+' links skipped'].filter(Boolean);
    if (reasons.length) partial=true;
    if (['inbox','outbox'].includes(roots[0])) {
      mediaPartial ||= !!reasons.length;
      mediaBytes+=old;
      mediaFiles+=count;
    }
    lines.push(label+': '+(capped || errors ? 'at least ' : '')+size(bytes)+(reasons.length?' ('+reasons.join(', ')+')':'')+(roots.length===1 && roots[0]!=='mlx' ? ' · '+count+(count===1?' file':' files')+' unchanged for 90+ days ('+size(old)+'), review only' : ''));
  }
  const mediaCount=mediaFiles+' older file'+(mediaFiles===1?'':'s');
  lines.splice(1,0,mediaPartial?'Media review incomplete · ' +mediaCount+' seen ('+size(mediaBytes)+').':
    mediaFiles?'Media to review · '+mediaCount+' ('+size(mediaBytes)+'). Verify backups first.':
    'No media aged 90+ days found in inbox or outbox.');
  if(mlx.weights||mlx.other)lines.push('MLX files counted above · model folders '+size(mlx.weights)+' · remaining tools and files '+size(mlx.other)+'.');
  if (partial) lines.push('Partial scan: see each section for exclusions. Links are never followed.');
  lines.push('Keep learning records, tasks and models. Age does not prove a file is unused. Confirm originals and backups before removing media. Nothing deleted.',
    'Logical sizes exclude Ollama weights and project checkouts. Use models for installed weights and health for system memory.');
  return lines.join('\n');
}
module.exports={audit};
