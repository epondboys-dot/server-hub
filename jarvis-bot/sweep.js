'use strict';
// Dec 16 (owner): "a file sweep across the FL PC and PA PC to make sure information is on Jarvis and organized
// correctly on Jarvis, then I can help clean up or reorganize." First pass lists only: work files by project and kind,
// git repos with work that isn't on GitHub, Claude artifacts, and files that look private. Nothing is copied, moved or
// changed. Lists live in ~/hub/sweep: <machine>-files.ndjson, <machine>-repos.ndjson, <machine>-summary.ndjson and
// claude.json. The FL PC list is made on that PC; the PA PC list comes from its worker's read-only `inventory`.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

const MACHINES={'fl-pc':'FL PC','pa-pc':'PA PC'};
// Path words that place a file in a project. First match wins, so the specific names come first.
const PLACES=[
  [/lax[-_ ]?sixes|lacrosse|\blax\b|sixes|cursor-lax/i,'sixes'],
  [/crease/i,'crease'],
  [/retro|arcade|rewind/i,'retro'],
  [/\bx3\b|x3[-_]|combine/i,'x3'],
  [/trading|daytrading|\bdesk\b/i,'trading'],
  [/bridges|brilliance|\bbtb\b|501c/i,'bridges'],
  [/server-hub|jarvis/i,'hub'],
];
// Names that may hold personal, legal or money details: listed by name only, never copied unless the owner says so.
const PRIVATE=/\b(?:tax(?:es)?|w-?2|1099|passport|l+icen[cs]e|filing|concussion|diagnos\w*|ssn|social security|bank|statement|payroll|invoice|receipt|medical|patient|hipaa|password|credential|secret|token|insurance|lease|mortgage|consent|approval|contract|signed|id card|birth)\b/i;
// Installed engines and games, not work. Dec 16: the first PA PC sweep listed 12,325 "to sort", nearly all of them the
// Unreal Engine 5.8 install (G:\UE_5.8\Engine\…) and game launchers; game anti-cheat LICENSE files also read as private.
const NOISE=/\\(?:Fortnite|FortniteGame|Steam|steamapps|Riot Games|Epic Games|UE_\d[\d.]*|Ubisoft Game Launcher|RogueCompany|OffTheGrid\w*|FallGuys|EasyAntiCheat|XDefiant|Battle\.net|EA Games|Origin Games)\\/i;

function readLines(file){
  try{return fs.readFileSync(file,'utf8').replace(/^﻿/,'').split(/\r?\n/).filter(Boolean).map(l=>{try{return JSON.parse(l.replace(/^﻿/,''));}catch{return null;}}).filter(Boolean);}
  catch{return [];}
}
function placeOf(p,root){
  const rel=String(p).slice(String(root||'').length);
  for(const [re,key] of PLACES)if(re.test(rel))return key;
  return null;
}
function repoState(r){
  if(!r.remote)return 'not on GitHub';
  const dirty=Number(r.dirty)||0,ahead=Number(r.ahead)||0;
  if(dirty&&ahead)return dirty+' changed files and '+ahead+' commits not pushed';
  if(dirty)return dirty+' changed file'+(dirty===1?'':'s')+' not committed';
  if(ahead)return ahead+' commit'+(ahead===1?'':'s')+' not pushed';
  return 'all on GitHub';
}

function load(dir=path.join(os.homedir(),'hub','sweep')){
  let names=[];
  try{names=fs.readdirSync(dir);}catch{return null;}
  const files=[],repos=[],roots=[];
  let at=0;
  for(const name of names){
    const m=/^([a-z0-9-]+)-(files|repos|summary)\.ndjson$/.exec(name);
    if(!m||!MACHINES[m[1]])continue;
    try{at=Math.max(at,fs.statSync(path.join(dir,name)).mtimeMs);}catch{}
    const rows=readLines(path.join(dir,name)).filter(r=>r.machine===m[1]);
    if(m[2]==='files')files.push(...rows.filter(r=>!r.type||r.type==='file'));
    else if(m[2]==='repos')repos.push(...rows.filter(r=>!r.type||r.type==='repo'));
    else roots.push(...rows.filter(r=>!r.type||r.type==='root'));
  }
  // The PA PC worker sends everything in one stream.
  for(const name of names.filter(n=>/^pa-pc\.ndjson$/.test(n))){
    for(const r of readLines(path.join(dir,name)).filter(r=>r.machine==='pa-pc'))(r.type==='repo'?repos:r.type==='root'?roots:files).push(r);
    try{at=Math.max(at,fs.statSync(path.join(dir,name)).mtimeMs);}catch{}
  }
  let claude=[];
  try{claude=JSON.parse(fs.readFileSync(path.join(dir,'claude.json'),'utf8')).items||[];}catch{}
  if(!files.length&&!repos.length&&!claude.length)return null;
  return {at:Math.round(at),files,repos,roots,claude};
}

function summary(data,{limit=14}={}){
  if(!data)return null;
  const seen=new Map();
  for(const f of data.files){const k=String(f.name).toLowerCase()+'|'+f.size;seen.set(k,(seen.get(k)||0)+1);}
  const rows=data.files.filter(f=>typeof f.path==='string'&&typeof f.name==='string').map(f=>({
    name:f.name.slice(0,120),kind:f.kind||'Other',machine:f.machine,where:shorten(f.path,f.root),size:Number(f.size)||0,
    at:Date.parse(f.mtime)||null,project:placeOf(f.path,f.root),private:PRIVATE.test(f.name.replace(/[_-]/g,' ')),
    noise:NOISE.test(f.path),dup:(seen.get(String(f.name).toLowerCase()+'|'+f.size)||0)>1}));
  const real=rows.filter(r=>!r.noise);
  const newest=(a,b)=>(b.at||0)-(a.at||0);
  const byProject={};
  for(const r of real.filter(r=>r.project&&!r.private)){
    const p=byProject[r.project]||={count:0,kinds:{},machines:{},files:[]};
    p.count++;p.kinds[r.kind]=(p.kinds[r.kind]||0)+1;p.machines[r.machine]=(p.machines[r.machine]||0)+1;p.files.push(r);
  }
  for(const p of Object.values(byProject))p.files=p.files.sort(newest).slice(0,limit);
  const unsorted=real.filter(r=>!r.project&&!r.private).sort(newest);
  const priv=real.filter(r=>r.private);
  return {at:data.at,total:real.length,skipped:rows.length-real.length,dupes:real.filter(r=>r.dup).length,
    machines:Object.keys(MACHINES).map(m=>({key:m,name:MACHINES[m],files:real.filter(r=>r.machine===m).length,
      roots:data.roots.filter(r=>r.machine===m).map(r=>({root:r.root,listed:r.listed,scanned:r.scanned}))})).filter(m=>m.files||m.roots.length),
    byProject,unsorted:{count:unsorted.length,files:unsorted.slice(0,40)},
    private:{count:priv.length,files:priv.sort(newest).slice(0,12).map(r=>({name:r.name,machine:r.machine,where:r.where}))},
    repos:data.repos.filter(r=>typeof r.path==='string').map(r=>({machine:r.machine,where:r.path,remote:String(r.remote||'').replace(/^https:\/\/github\.com\//,'').replace(/\.git$/,''),
      state:repoState(r),ok:repoState(r)==='all on GitHub',project:placeOf(r.path,'')})),
    claude:data.claude.filter(c=>/^https:\/\/claude\.ai\/artifact\/[A-Za-z0-9]+$/.test(c.url||'')).map(c=>({title:String(c.title).slice(0,120),kind:c.kind,project:c.project,url:c.url,at:Date.parse(c.updated)||null}))};
}
function shorten(p,root){
  const parts=String(p).split(/[\\/]/).filter(Boolean);
  return parts.length>4?parts.slice(0,2).join('\\')+'\\…\\'+parts.slice(-2,-1).join('\\'):parts.slice(0,-1).join('\\');
}

function text(s){
  if(!s)return 'No file sweep yet. The FL PC list is made on that PC; send `sweep pa` to list the PA PC.';
  const projects=Object.entries(s.byProject).sort((a,b)=>b[1].count-a[1].count).map(([k,p])=>k+' '+p.count);
  const repos=s.repos.filter(r=>!r.ok);
  return ['**File sweep** · '+s.total+' work files'+(s.machines.length?' on '+s.machines.map(m=>m.name+' ('+m.files+')').join(', '):''),
    '- By project: '+(projects.join(', ')||'none'),
    '- Needs sorting: '+s.unsorted.count+' · private-looking (not copied): '+s.private.count+' · same name and size in more than one place: '+s.dupes,
    '- Repos: '+(repos.length?repos.map(r=>r.where+' ('+r.state+')').join('; '):'all on GitHub'),
    '- Claude artifacts: '+s.claude.length,
    'Open the brain → Sweep to go through them. Nothing has been copied or changed.'].join('\n');
}

let cache=null;
function current(dir){
  const data=load(dir);
  if(!data)return null;
  if(cache&&cache.at===data.at&&cache.n===data.files.length)return cache.value;
  const value=summary(data);
  cache={at:data.at,n:data.files.length,value};
  return value;
}
// Saves the PA PC worker's inventory output (one JSON object per line).
function savePa(output,dir=path.join(os.homedir(),'hub','sweep')){
  const lines=String(output||'').split(/\r?\n/).filter(l=>/^\{.*"machine":"pa-pc".*\}$/.test(l.trim()));
  if(!lines.length)throw Error(String(output||'No inventory output').slice(0,200));
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,'pa-pc.ndjson'),tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,lines.join('\n')+'\n',{mode:0o600});
  fs.renameSync(tmp,file);
  return lines.length;
}
module.exports={load,summary,text,current,savePa,placeOf,repoState,PRIVATE,NOISE};
