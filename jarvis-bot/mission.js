'use strict';
// The owner's mission for Jarvis (MISSION.md, Dec 16: "ensure Jarvis knows the goal and what it's trying to achieve").
// The "In short" paragraph goes into chat, the brain view and Hub planning; `mission` in Discord shows the whole file.
const fs=require('node:fs'),path=require('node:path');
const PLACES=[path.join(__dirname,'MISSION.md'),path.join(__dirname,'..','MISSION.md')];
function text(read=f=>fs.readFileSync(f,'utf8')){
  for(const f of PLACES){try{return read(f);}catch{}}
  return '';
}
function section(md,name){
  const m=new RegExp('^## '+name+'\\s*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))','m').exec(md||'');
  return m?m[1].trim():'';
}
// One paragraph, bounded so small local models keep room for the question.
function brief(md=text()){
  return section(md,'In short').replace(/\s+/g,' ').slice(0,900);
}
// Discord reply: the short version, the owner's asks as headings only, the rules and the known gaps.
function reply(md=text()){
  if(!md)return 'No mission file is installed yet. It lives in MISSION.md in server-hub.';
  const bullets=s=>section(md,s).split(/\r?\n/).filter(l=>/^(?:- |\d+\. )/.test(l)).map(l=>l.replace(/\*\*([^*]+)\*\*/g,'$1'));
  const asks=bullets('What the owner has asked for').map(l=>l.replace(/^- ([^.]+\.).*$/,'- $1'));
  return ['**Jarvis mission**',brief(md),'','**What you asked for**',...asks,'','**Known gaps**',...bullets('Known gaps \\(.*?\\)'),
    '','Rules and measures: MISSION.md in server-hub.'].join('\n').slice(0,1900);
}
module.exports={text,section,brief,reply};
