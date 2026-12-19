'use strict';
const gmail=require('./gmail');
const {mask}=require('./training');
const base='https://www.googleapis.com/drive/v3/';
const types=new Map([
  ['application/vnd.google-apps.document',['Doc','text/plain']],
  ['application/vnd.google-apps.spreadsheet',['Sheet (first tab only)','text/csv']],
  ['application/vnd.google-apps.presentation',['Slides','text/plain']]
]);
const sessions=new Map();
const validId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,200}$/.test(id);
const valid=row=>validId(row?.id) && types.has(row.mimeType) && row.ownedByMe===true && row.trashed===false;
async function verifiedDrive(access,expected,request=fetch,folder=null) {
  if (!access || !expected) throw Error('Missing account');
  async function get(route,params) {
    const res=await request(base+route+'?'+new URLSearchParams(params),{
      headers:{Authorization:'Bearer '+access},redirect:'error',signal:AbortSignal.timeout(30000)
    });
    if (!res.ok) throw Error('Drive unavailable');
    return res;
  }
  const info=await (await get('about',{fields:'user(emailAddress)'})).json();
  if (info.user?.emailAddress?.toLowerCase()!==expected) throw Error('Wrong Drive account');
  const fields='id,name,mimeType,ownedByMe,trashed,version,parents';
  const allowed=row=>valid(row) && (folder===null || (validId(folder) && row.parents?.includes(folder)));
  const folderType='application/vnd.google-apps.folder';
  return {
    // Dec 16: the brain lists a project's Drive files (names and links only). Bridges stays inside its own folder.
    async findFolder(name) {
      if (folder!==null) throw Error('Not for this account');
      const q="mimeType = '"+folderType+"' and trashed = false and 'me' in owners and name = '"+name.replaceAll('\\','\\\\').replaceAll("'","\\'")+"'";
      const page=await (await get('files',{q,fields:'files(id,name)',spaces:'drive',pageSize:'5'})).json();
      return (page.files||[]).filter(f=>validId(f.id))[0]?.id||null;
    },
    async list(parent,{folders=false}={}) {
      if (!validId(parent) || folder!==null && parent!==folder) throw Error('Folder not allowed');
      const q="'"+parent+"' in parents and trashed = false and "+(folders?"mimeType = '"+folderType+"'":"mimeType != '"+folderType+"'");
      const page=await (await get('files',{q,fields:'files(id,name,mimeType,modifiedTime,webViewLink,ownedByMe)',spaces:'drive',
        orderBy:'modifiedTime desc',pageSize:'50'})).json();
      return (page.files||[]).filter(f=>validId(f.id)&&typeof f.name==='string');
    },
    async search(term) {
      if (folder!==null && !validId(folder)) throw Error('Set Bridges folder first');
      const escaped=term.replaceAll('\\','\\\\').replaceAll("'","\\'");
      const formats=[...types.keys()].map(t=>"mimeType = '"+t+"'").join(' or ');
      const q=(folder===null?'':"'"+folder+"' in parents and ")+"trashed = false and 'me' in owners and ("+formats+") and name contains '"+escaped+"'";
      const page=await (await get('files',{q,fields:'files('+fields+')',spaces:'drive',orderBy:'modifiedTime desc',pageSize:'10'})).json();
      return (page.files||[]).filter(allowed).slice(0,10);
    },
    async excerpt(row) {
      if (!allowed(row)) throw Error('Unsupported file');
      const route='files/'+row.id;
      const current=await (await get(route,{fields})).json();
      if (!allowed(current) || current.id!==row.id || current.mimeType!==row.mimeType ||
          !row.version || current.version!==row.version) throw Error('Search again');
      const response=await get(route+'/export',{mimeType:types.get(row.mimeType)[1]});
      const chunks=[];
      let remaining=12000;
      for await (const chunk of response.body) {
        chunks.push(chunk.subarray(0,remaining));
        remaining-=Math.min(remaining,chunk.length);
        if (!remaining) break;
      }
      const content=Buffer.concat(chunks).toString('utf8').trim();
      if (!content || mask(content)!==content || /\[masked\]/i.test(content)) throw Error('Unavailable excerpt');
      return content;
    }
  };
}
async function command(text,scope,cfg,{open=gmail.driveConnection,mail=gmail.connect,answer=gmail.answerDocument,now=Date.now()}={}) {
  const parsed=/^(bridges\s+)?(google status|drive search (.{1,120})|drive ask ([1-9]|10) (.{1,500}))$/i.exec(text.trim());
  if (!parsed) return 'Use google status, drive search <title> or drive ask <number> <question>. Prefix with bridges for that account.';
  const account=parsed[1]?'bridges':'personal', key=account+'/'+scope;
  if (parsed[2].toLowerCase()==='google status') {
    const [m,d]=await Promise.allSettled([mail(account),open(account,cfg)]);
    const label=r=>r.status==='fulfilled'?'verified':'unavailable';
    return account+' · Gmail profile '+label(m)+' · Drive profile '+label(d)+(account==='bridges' && !validId(cfg.BRIDGES_DRIVE_FOLDER_ID)?' · approved folder not configured':'');
  }
  for (const [id,s] of sessions) if (s.until<=now) sessions.delete(id);
  if (account==='bridges' && !validId(cfg.BRIDGES_DRIVE_FOLDER_ID)) return 'Set BRIDGES_DRIVE_FOLDER_ID to the approved non-client folder before using Bridges Drive.';
  if (parsed[3]) {
    sessions.delete(key);
    const rows=await (await open(account,cfg)).search(parsed[3]);
    sessions.set(key,{rows,until:now+600000});
    return account+' Drive · up to 10 owned files · numbers expire in 10 minutes\n'+
      (rows.map((r,i)=>(i+1)+'. '+gmail.clean(r.name)+' · '+types.get(r.mimeType)[0]).join('\n') || 'No matching Docs, Sheets or Slides.');
  }
  const row=sessions.get(key)?.rows[Number(parsed[4])-1];
  if (!row) return 'Search this account again before selecting a file.';
  const excerpt=await (await open(account,cfg)).excerpt(row);
  const result=await answer(cfg,{question:parsed[5],untrustedDocument:excerpt});
  return account+' · '+gmail.clean(row.name)+' · '+types.get(row.mimeType)[0]+' · first 12 KB only\n'+
    result.replace(/https?:\/\/\S+|www\.\S+/gi,'[link]').slice(0,1500);
}
// Dec 16 (owner): the Librarian may write to the Jarvis Brain folder, and only there. Google can't limit an app to one
// folder, so this checks before every write that the target folder is the brain folder or sits inside it.
const FOLDER_TYPE='application/vnd.google-apps.folder';
const LABELS={hub:'Hub',x3:'X3',retro:'Retro',crease:'The Crease',sixes:'Sixes',trading:'Trading',general:'General'};
async function brainWriter(access,expected,{root,allowedId=null,request=fetch}={}) {
  if (!access || !expected || !validId(root)) throw Error('Missing brain folder');
  async function call(url,options={}) {
    const res=await request(url,{...options,headers:{Authorization:'Bearer '+access,...(options.headers||{})},
      redirect:'error',signal:AbortSignal.timeout(120000)});
    if (res.status===401 || res.status===403) throw Error('Drive write not allowed: reconnect with --drive-write');
    if (!res.ok) throw Error('Drive unavailable');
    return res.json();
  }
  const meta=id=>call(base+'files/'+id+'?'+new URLSearchParams({fields:'id,name,mimeType,ownedByMe,trashed,parents'}));
  const info=await call(base+'about?'+new URLSearchParams({fields:'user(emailAddress)'}));
  if (info.user?.emailAddress?.toLowerCase()!==expected) throw Error('Wrong Drive account');
  const top=await meta(root);
  if (top.mimeType!==FOLDER_TYPE || top.ownedByMe!==true || top.trashed!==false ||
    !(root===allowedId || /^jarvis brain$/i.test(String(top.name||'').trim()))) throw Error('Not the Jarvis Brain folder');
  async function inside(id) {
    let cur=id;
    for (let i=0;i<12 && validId(cur);i++) {
      if (cur===root) return true;
      let m;
      try { m=await meta(cur); } catch { return false; } // a parent Jarvis can't read is outside by definition
      if (m.trashed || !m.parents?.length) return false;
      cur=m.parents[0];
    }
    return false;
  }
  const folders=new Map();
  async function folderFor(project) {
    const key=Object.hasOwn(LABELS,project)?project:'general';
    if (folders.has(key)) return folders.get(key);
    const q="'"+root+"' in parents and trashed = false and mimeType = '"+FOLDER_TYPE+"'";
    const list=await call(base+'files?'+new URLSearchParams({q,fields:'files(id,name)',pageSize:'100'}));
    const {projectFor}=require('./brain-drive');
    let hit=(list.files||[]).find(f=>validId(f.id) && (f.name===LABELS[key] || projectFor(f.name)===key));
    if (!hit) hit=await call(base+'files?fields=id,name,parents',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:LABELS[key],mimeType:FOLDER_TYPE,parents:[root]})});
    if (!validId(hit?.id) || !(await inside(hit.id))) throw Error('Outside the Jarvis Brain folder');
    folders.set(key,hit.id);
    return hit.id;
  }
  return {
    inside,folderFor,
    async upload({project='general',name,data,verify=false,mimeType='application/octet-stream'}) {
      const parent=await folderFor(project);
      if (!(await inside(parent))) throw Error('Outside the Jarvis Brain folder');
      const boundary='jarvis'+require('node:crypto').randomUUID().replace(/-/g,'');
      const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+
        JSON.stringify({name:String(name).slice(0,200),parents:[parent]})+'\r\n--'+boundary+'\r\nContent-Type: '+mimeType+'\r\n\r\n'),
        Buffer.from(data),Buffer.from('\r\n--'+boundary+'--')]);
      const up=await call('https://www.googleapis.com/upload/drive/v3/files?'+new URLSearchParams({uploadType:'multipart',
        fields:'id,name,parents,webViewLink,sha256Checksum'}),{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
      if (!validId(up?.id) || !up.parents?.includes(parent)) throw Error('Drive did not confirm the upload');
      if(verify&&up.sha256Checksum!==require('node:crypto').createHash('sha256').update(data).digest('hex'))throw Error('Checksum unverified');
      return {id:up.id,link:typeof up.webViewLink==='string'&&up.webViewLink.startsWith('https://')?up.webViewLink:null};
    }
  };
}
module.exports={verifiedDrive,command,brainWriter};
