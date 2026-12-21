'use strict';
// Dec 16 (owner): Google Docs, Slides and Sheets show under each project's Artifacts in the brain, read-only, as links
// that open in Google. Personal Drive: a folder named "Jarvis Brain" (or BRAIN_DRIVE_FOLDER_ID) with one subfolder per
// project, named like the project ("Retro", "X3", "Hub", "Sixes", "Crease", "Trading"). Bridges: only the Bridges
// account's BRIDGES_DRIVE_FOLDER_ID. Refreshed in the background; the brain shows the last result and never waits on
// Google. Only names, kinds, dates and links are kept, never file contents.
const {createHash}=require('node:crypto');
const {PROJECTS,NAME_OF}=require('./project-catalog');

const KINDS={
  'application/vnd.google-apps.document':['Google Doc','Documents'],
  'application/vnd.google-apps.presentation':['Google Slides','Presentations'],
  'application/vnd.google-apps.spreadsheet':['Google Sheet','Data'],
  'application/pdf':['PDF','Documents'],
  // Dec 16 test pass: Office files and plain text dropped into a project folder were skipped ("1 file" for 2 in X3).
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['Word file','Documents'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':['PowerPoint','Presentations'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['Excel file','Data'],
  'text/plain':['Text','Documents'],'text/markdown':['Markdown','Documents'],'text/csv':['CSV','Data'],
  'image/png':['Image','Images'],'image/jpeg':['Image','Images'],
  'video/mp4':['Video','Videos'],
};
const DECK=/\b(?:deck|slides?|presentation|pitch)\b/i;
const FOLDER='Jarvis Brain';
const link=url=>{try{const u=new URL(url);return u.protocol==='https:'&&['docs.google.com','drive.google.com'].includes(u.hostname)?u.href:null;}catch{return null;}};

// Folder names are matched loosely: "Retro game platform", "The crease", "Lacrosse SIXES game", "Trading Robot".
function projectFor(name){
  const words=String(name||'').trim().toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const n=words.join('-');
  if(n==='bridges-test')return 'bridges-test';
  const exact=NAME_OF[PROJECTS[n]]||Object.values(NAME_OF).find(k=>k===n);
  if(exact)return exact;
  const hits=new Set();
  for(let i=0;i<words.length;i++)for(const w of [words[i],words.slice(i,i+2).join('-'),words.slice(i,i+3).join('-')]){
    const key=NAME_OF[PROJECTS[w]]||(['hub','bridges'].includes(w)?w:null);
    if(key)hits.add(key);
  }
  return hits.size===1?[...hits][0]:null;
}
function item(file,account,project){
  const kind=KINDS[file.mimeType],url=link(file.webViewLink);
  if(!kind||!url)return null;
  const group=kind[1]==='Documents'&&file.mimeType==='application/pdf'&&DECK.test(file.name.replace(/[_-]/g,' '))?'Presentations':kind[1];
  return {id:createHash('sha256').update(JSON.stringify(['drive',account,file.id])).digest('hex'),name:file.name.slice(0,120),
    type:file.mimeType,kind:kind[0],group,url,at:Date.parse(file.modifiedTime)||null,account,project};
}

function create({connect=(account,cfg={})=>require('./gmail').driveConnection(account,cfg),now=Date.now}={}){
  const state={at:0,byProject:{},folder:null,error:null,running:null};
  async function personal(cfg,out){
    const drive=await connect('personal');
    const root=cfg.BRAIN_DRIVE_FOLDER_ID||await drive.findFolder(FOLDER);
    state.folder=root?'found':'missing';
    if(!root)return;
    for(const sub of (await drive.list(root,{folders:true})).slice(0,20)){
      const key=projectFor(sub.name);
      if(!key||key==='bridges'||key==='bridges-test')continue; // Bridges files come only from the Bridges account
      for(const f of (await drive.list(sub.id)).slice(0,25)){if(/bridges|brilliance|bridgemetric|(?:^|[^a-z0-9])btb(?:[^a-z0-9]|$)/i.test(f.name))continue;const x=item(f,'personal',key);if(x)(out[key]||=[]).push(x);}
    }
  }
  async function bridges(cfg,out){
    if(!/^[A-Za-z0-9_-]{10,200}$/.test(cfg.BRIDGES_DRIVE_FOLDER_ID||''))return;
    const drive=await connect('bridges',cfg);
    for(const f of (await drive.list(cfg.BRIDGES_DRIVE_FOLDER_ID)).slice(0,25)){const x=item(f,'bridges','bridges');if(x)(out.bridges||=[]).push(x);}
  }
  async function refresh(cfg={},{force=false}={}){
    if(state.running)return state.running;
    if(!force&&state.at&&now()-state.at<10*60000)return state;
    state.running=(async()=>{
      const out={},errors=[];
      await personal(cfg,out).catch(e=>errors.push('personal Drive: '+e.message));
      await bridges(cfg,out).catch(e=>errors.push('Bridges Drive: '+e.message));
      state.byProject=out;state.at=now();state.error=errors.join('; ')||null;
      return state;
    })();
    try{return await state.running;}finally{state.running=null;}
  }
  return {refresh,files:key=>state.byProject[key]||[],status:()=>({at:state.at,folder:state.folder,error:state.error,
    count:Object.values(state.byProject).reduce((n,l)=>n+l.length,0)})};
}

let shared=null;
module.exports={create,shared:()=>shared||=create(),projectFor,item,FOLDER};
