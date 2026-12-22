'use strict';
// Save public profile and direct post links in HQ or an owner DM.
// No credentials, network reads, publishing, training or trade signals.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {stockNames}=require('./desk-research');
const platforms=['x','instagram','tiktok'];
const help='Use social profile x @handle (also instagram or tiktok), social unlink x, social save [ticker] <direct post URL>, social inbox or social research [ticker]. Links only. No feed or posting access.';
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
const matches=text=>/^social(?:$|\s+(?:profiles?|save|inbox|unlink|research)\b)/i.test(text);
function evidence(j,ticker,now){
  const d=j?.desk;
  if(j?.running!==true||d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull')
    return 'Webull paper evidence unavailable.';
  const rows=d.research?.feeds;
  const matches=Array.isArray(rows)?rows.filter(r=>r?.symbol===ticker):[];
  const f=matches.length===1?matches[0].evidence:null;
  if(!Number.isSafeInteger(f?.lastAt)||f.lastAt<=0||f.lastAt>now||now-f.lastAt>7*86400000)
    return 'No usable paper observation in the past week.';
  const age=Math.floor((now-f.lastAt)/60000);
  const timing=v=>['recent','delayed','denied','missing','future'].includes(v)?v:'unknown';
  const halt=['no match','match','off','unavailable'].includes(f.halt)?f.halt:'unknown';
  const study=j.hardOff===true?'':require('./desk-evidence').ticker(d,ticker);
  return 'Paper snapshot · '+age+' min ago'+(f.overdue===true||now-f.lastAt>1200000?' · stale':'')+
    ' · at capture, depth '+timing(f.depth)+', bars '+timing(f.bars)+', halt check '+halt+'.'+
    (study?'\n'+study+' These are desk-wide observations for this ticker, independent of saved links.':'');
}
async function compare(ticker,links,read){
  let note='Paper evidence unavailable.';
  try{
    const r=await read();
    if(r.ok===true)note=evidence(JSON.parse(r.out),ticker,Date.now());
  }catch{}
  const counts=platforms.map(k=>[k,links.filter(url=>new URL(url).hostname.replace(/^www\./,'')===k+'.com').length]);
  return ['**'+ticker+'** · '+links.length+' saved · '+counts.filter(([,n])=>n).map(([k,n])=>k+' '+n).join(', '),
    note,'Posts unread. Links and timing cannot verify a claim or establish independent sources.',
    'Review the original announcement and its date before relying on it. Latest links:',
    ...links.slice(0,5).map(url=>'<'+url+'>')].join('\n');
}
function handle(text,m,dir=path.join(os.homedir(),'hub','social'),read){
  if(!matches(text)||!m.owner||m.profile!=='owner'||m.bot||m.brain||m.attachments||
    !(m.dm||m.channel===m.home)||!/^\d{17,20}$/.test(m.author))return null;
  const file=path.join(dir,m.author+'.json');
  try{
    let data={profiles:{},links:[]};
    try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
    const {profiles,links,tags={}}=data;
    if(!tags||typeof tags!=='object'||Array.isArray(tags)||
       Object.entries(tags).some(([url,ticker])=>!links.includes(url)||!stockNames.includes(ticker)))throw Error();
    if(!Array.isArray(links)||links.length>100||links.some(s=>!s||canonical(s)!==s)||
       !profiles||Array.isArray(profiles)||typeof profiles!=='object'||
       Object.entries(profiles).some(([k,v])=>!profile(k,v)))throw Error();
    function save(){
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const tmp=file+'.'+require('node:crypto').randomUUID();
      fs.writeFileSync(tmp,JSON.stringify({profiles,links,tags}),{mode:0o600,flag:'wx'});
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
    const research=/^social research(?: \$?([a-z]{1,5}))?$/i.exec(text);
    if(research){
      const ticker=research[1]?.toUpperCase();
      if(!ticker){
        const rows=stockNames.map(k=>k+' '+links.filter(url=>tags[url]===k).length);
        return ['**Unverified social links**',rows.join(' · '),
          (links.length-Object.keys(tags).length)+' untagged',
          'Use social save AAPL <URL> to tag a link, then social research AAPL for paper timing.'].join('\n');
      }
      if(!stockNames.includes(ticker))return 'Supported paper research symbols · '+stockNames.join(', ');
      const saved=links.filter(url=>tags[url]===ticker);
      if(!saved.length)return 'No saved links for '+ticker+'. Use social save '+ticker+' <URL>.';
      return compare(ticker,saved,read);
    }
    const add=/^social save (?:\$?([a-z]{1,5}) )?(?:<([^<>\s]+)>|([^<>\s]+))$/i.exec(text);
    if(add){
      const ticker=add[1]?.toUpperCase();
      if(ticker&&!stockNames.includes(ticker))return 'Supported paper research symbols · '+stockNames.join(', ');
      const url=canonical(add[2]||add[3]);
      if(!url)return 'Use a direct HTTPS X post, Instagram post or reel, or TikTok video link.';
      if(links.includes(url)){
        if(!ticker||tags[url]===ticker)return 'Already in your social inbox.';
        tags[url]=ticker;save();
        return 'Existing link tagged '+ticker+'.';
      }
      if(links.length>=100)return 'Social inbox full (100 links). No change.';
      if(ticker)tags[url]=ticker;
      links.unshift(url);save();
      return 'Link saved in your social inbox'+(ticker?' for '+ticker:'')+'. The post was not fetched.';
    }
    const page=/^social inbox(?: ([1-9]|10))?$/i.exec(text);
    if(!page)return help;
    const n=Number(page[1]||1),i=(n-1)*10;
    return ['**Social inbox** · page '+n+' of '+Math.max(1,Math.ceil(links.length/10)),
      ...links.slice(i,i+10).map(url=>(tags[url]?tags[url]+' · ':'')+'<'+url+'>'),...(i>=links.length?['No links here.']:[])].join('\n');
  }catch{return 'Social inbox unavailable. Check local storage.';}
}
module.exports={matches,handle,canonical};
