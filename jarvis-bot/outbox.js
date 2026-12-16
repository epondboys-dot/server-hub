'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {mask}=require('./training');
const limit=8*1024*1024;
function directory(id,create=false,home=os.homedir()) {
  if (!/^(T\d+|I\d+)$/.test(id)) throw Error('Invalid outbox ID');
  let dir=fs.realpathSync(home);
  for (const segment of ['hub','outbox',id]) {
    dir=path.join(dir,segment);
    if (create && !fs.existsSync(dir)) fs.mkdirSync(dir,{mode:0o700});
    if (!fs.lstatSync(dir).isDirectory()) throw Error('Invalid outbox directory');
  }
  return dir;
}
const NAME=/^[\w -]+\.(png|jpg|jpeg|webp|gif|pdf|svg|md|csv|txt|json)$/i;
const RISKY=/credential|passw|secret|token|settings|config|private|(?:^|[_ -])(?:keys?|env|id_rsa|ssh)(?:[_. -]|$)/i;
function acceptable(name,data) {
  if (!data.length || data.length>limit || !NAME.test(name) || RISKY.test(name)) return false;
  const ext=path.extname(name).toLowerCase();
  const text=data.toString('utf8');
  if (mask(text)!==text || /PRIVATE KEY-----|(?:token|secret|password|api[_-]?key|authorization)["']?\s*[:=]|Bearer\s+\S+|\[masked\]/i.test(text)) return false;
  const signatures={'.png':'89504e470d0a1a0a','.jpg':'ffd8ff','.jpeg':'ffd8ff','.pdf':'255044462d','.gif':'47494638'};
  if (signatures[ext]) return data.subarray(0,8).toString('hex').startsWith(signatures[ext]);
  if (ext==='.webp') return text.startsWith('RIFF') && data.toString('ascii',8,12)==='WEBP';
  if (text.includes('\0') || text.includes('\ufffd')) return false;
  if (ext==='.svg') return /^\s*<svg\b/i.test(text) && !/<(?!\/?(?:svg|g|rect|circle|path|text|tspan|line|polyline|polygon|title|desc|ellipse)\b)|\bon\w+\s*=|href\s*=|url\s*\(|style\s*=|&#/i.test(text);
  if (ext==='.json') {try {JSON.parse(text);} catch {return false;}}
  return true;
}
function files(id,home) {
  const result=[];
  let dir,names;
  try {dir=directory(id,false,home); names=fs.readdirSync(dir);} catch {return [];}
  for (const name of names) {
    const file=path.join(dir,name);
    let fd;
    try {
      const st=fs.lstatSync(file);
      if (!st.isFile() || st.nlink!==1 || st.size>limit) continue;
      fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
      const opened=fs.fstatSync(fd);
      if (opened.ino!==st.ino || opened.dev!==st.dev || opened.nlink!==1 || opened.size>limit || fs.realpathSync(file)!==file) continue;
      const data=fs.readFileSync(fd);
      if (acceptable(name,data)) result.push({name:name.replace(/ +/g,'_'),data});
    } catch {continue;} finally {if(fd!==undefined)fs.closeSync(fd);}
    if (result.length===10) break;
  }
  return result;
}
// Dec 16: the brain lists build outputs by name and size only; the content checks above run when one is opened.
function list(id,home) {
  let dir,names;
  try {dir=directory(id,false,home); names=fs.readdirSync(dir).sort();} catch {return [];}
  const out=[];
  for (const name of names) {
    if (!NAME.test(name) || RISKY.test(name)) continue;
    try { const st=fs.lstatSync(path.join(dir,name)); if (st.isFile() && st.nlink===1 && st.size && st.size<=limit) out.push({name,size:st.size}); } catch {}
    if (out.length===10) break;
  }
  return out;
}
function read(id,name,home) {
  if (!NAME.test(name) || RISKY.test(name)) return null;
  let fd;
  try {
    const file=path.join(directory(id,false,home),name), st=fs.lstatSync(file);
    if (!st.isFile() || st.nlink!==1 || st.size>limit) return null;
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    const opened=fs.fstatSync(fd);
    if (opened.ino!==st.ino || opened.dev!==st.dev || opened.nlink!==1 || fs.realpathSync(file)!==file) return null;
    const data=fs.readFileSync(fd);
    return acceptable(name,data) ? data : null;
  } catch { return null; } finally { if (fd!==undefined) fs.closeSync(fd); }
}
function forTask(tasks,id,channel,home) {
  return tasks.some(t=>t.id===id && t.status==='done' && t.channel===channel && (!t.profile || t.profile==='owner')) ? files(id,home) : [];
}
module.exports={directory,files,list,read,forTask,acceptable};
