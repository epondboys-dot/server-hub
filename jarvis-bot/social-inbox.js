'use strict';
// Save public profile and direct post links in HQ or an owner DM.
// No credentials, network reads, publishing, training or trade signals.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const platforms=['x','instagram','tiktok'];
const help='Use social profile x @handle (also instagram or tiktok), social unlink x, social save <direct post URL>, social inbox or social inbox 2. Links only. No feed or posting access.';
function profile(key,name){
  if(typeof name!=='string'||!platforms.includes(key))return null;
  if(key==='x'){
    if(!/^\w{1,15}$/.test(name)||/^(home|search|messages|compose|settings|i|login|explore|notifications|intent)$/i.test(name))return null;
    return 'https://x.com/'+name;
  }
  if(!/^\w[\w.]{0,29}$/.test(name)||name.endsWith('.')||name.includes('..'))return null;
  if(key==='tiktok')return name.length<=24?'https://www.tiktok.com/@'+name:null;
  if(/^(reels?|p|explore|accounts|direct|stories)$/i.test(name))return null;
  return 'https://www.instagram.com/'+name+'/';
}
function canonical(raw){
  if(typeof raw!=='string'||raw.length>2048)return null;
  const url=raw.split(/[?#]/,1)[0];
  const x=/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w+)\/status\/(\d{1,20})\/?$/i.exec(url);
  if(x&&profile('x',x[1]))return profile('x',x[1].toLowerCase())+'/status/'+x[2];
  const ig=/^https:\/\/(?:www\.)?instagram\.com\/(p|reel)\/([\w-]{1,64})\/?$/.exec(url);
  if(ig)return 'https://www.instagram.com/'+ig[1]+'/'+ig[2]+'/';
  const tt=/^https:\/\/(?:www\.)?tiktok\.com\/@([\w.]+)\/video\/(\d{1,20})\/?$/.exec(url);
  if(tt&&profile('tiktok',tt[1]))return profile('tiktok',tt[1].toLowerCase())+'/video/'+tt[2];
  return null;
}
const matches=text=>/^social(?:$|\s+(?:profiles?|save|inbox|unlink)\b)/i.test(text);
function handle(text,m,dir=path.join(os.homedir(),'hub','social')){
  if(!matches(text)||!m.owner||m.profile!=='owner'||m.bot||m.brain||m.attachments||
    !(m.dm||m.channel===m.home)||!/^\d{17,20}$/.test(m.author))return null;
  const file=path.join(dir,m.author+'.json');
  try{
    let data={profiles:{},links:[]};
    try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    const {profiles,links}=data;
    if(!Array.isArray(links)||links.length>100||links.some(s=>!s||canonical(s)!==s)||
       !profiles||Array.isArray(profiles)||typeof profiles!=='object'||
       Object.entries(profiles).some(([k,v])=>!profile(k,v)))throw Error();
    function save(){
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const tmp=file+'.'+require('node:crypto').randomUUID();
      fs.writeFileSync(tmp,JSON.stringify({profiles,links}),{mode:0o600,flag:'wx'});
      try{fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
    }
    const set=/^social profile (x|instagram|tiktok) @?([\w.]+)$/i.exec(text);
    if(set){
      const key=set[1].toLowerCase(),url=profile(key,set[2]);
      if(!url)return help;
      profiles[key]=set[2];save();
      return 'Saved profile link <'+url+'>. No account permissions granted.';
    }
    const unlink=/^social unlink (x|instagram|tiktok)$/i.exec(text);
    if(unlink){
      delete profiles[unlink[1].toLowerCase()];save();
      return 'Profile link removed. Saved posts unchanged.';
    }
    if(/^social(?: profiles)?$/i.test(text)){
      return ['**Social links**',...platforms.map(k=>k+' · '+(profiles[k]?'<'+profile(k,profiles[k])+'>':'unset')),
        links.length+' saved links',help].join('\n');
    }
    const add=/^social save (?:<([^<>\s]+)>|([^<>\s]+))$/i.exec(text);
    if(add){
      const url=canonical(add[1]||add[2]);
      if(!url)return 'Use a direct HTTPS X post, Instagram post or reel, or TikTok video link.';
      if(links.includes(url))return 'Already in your social inbox.';
      if(links.length>=100)return 'Social inbox full (100 links). No change.';
      links.unshift(url);save();
      return 'Link saved in your social inbox. The post was not fetched.';
    }
    const page=/^social inbox(?: ([1-9]|10))?$/i.exec(text);
    if(!page)return help;
    const n=Number(page[1]||1),i=(n-1)*10;
    return ['**Social inbox** · page '+n+' of '+Math.max(1,Math.ceil(links.length/10)),
      ...links.slice(i,i+10).map(url=>'<'+url+'>'),...(i>=links.length?['No links here.']:[])].join('\n');
  }catch{return 'Social inbox unavailable. Check local storage.';}
}
module.exports={matches,handle,canonical};
