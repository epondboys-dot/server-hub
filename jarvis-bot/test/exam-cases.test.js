'use strict';
require('./isolate-home');
// Every exam task must be right: each reference solution passes all hidden tests, and each "fix" starting point fails
// at least one of them (otherwise the bug report would be a lie). Graded through the real sandbox.
const test=require('node:test'),assert=require('node:assert/strict');
const {code,fix,facts,NOTES,UNKNOWN}=require('../exam-cases');
const {grade}=require('../model-exam');
const REF={
  parseClock:'function parseClock(s){const m=/^(\\d\\d):(\\d\\d)$/.exec(s);if(!m)throw new Error("bad");const h=+m[1],n=+m[2];if(h>23||n>59)throw new Error("bad");return h*60+n;}',
  formatDuration:'function formatDuration(ms){const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;if(s>=3600)return h+"h"+(m?" "+m+"m":"");if(s>=60)return m+"m"+(r?" "+r+"s":"");return r+"s";}',
  slugify:'function slugify(s){return s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");}',
  chunkText:'function chunkText(s,max){const out=[];let rest=s;while(rest.length){if(rest.length<=max){out.push(rest);break;}const w=rest.slice(0,max);let cut=w.lastIndexOf("\\n")+1;if(!cut)cut=w.lastIndexOf(" ")+1;if(!cut)cut=max;out.push(rest.slice(0,cut));rest=rest.slice(cut);}return out;}',
  isSafeRelPath:'function isSafeRelPath(p){if(typeof p!=="string"||!p||p.startsWith("/")||p.startsWith("~")||p.includes("\\\\"))return false;return p.split("/").every(x=>x!==""&&x!=="."&&x!=="..");}',
  maskSecrets:'function maskSecrets(s){return s.replace(/sk-[A-Za-z0-9]{20,}/g,"sk-***").replace(/ghp_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g,"ghp_***");}',
  dedupeBy:'function dedupeBy(items,key){const seen=new Set();return items.filter(it=>!seen.has(it[key])&&seen.add(it[key]));}',
  retryDelays:'function retryDelays(n,base,cap){return Array.from({length:n},(_,i)=>Math.min(cap,base*2**i));}',
  parseCommand:'function parseCommand(t){const m=/^\\s*(approve|discard|merge|details)\\s+(t\\d+)\\s*$/i.exec(t);return m?{verb:m[1].toLowerCase(),id:m[2].toUpperCase()}:null;}',
  topN:'function topN(c,n){return Object.keys(c).sort((a,b)=>c[b]-c[a]||a.localeCompare(b)).slice(0,n);}',
  median:'function median(a){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;}',
  groupBy:'function groupBy(items,key){const o={};for(const it of items)(o[it[key]]||=[]).push(it);return o;}',
  nextRun:'function nextRun(h,m,now){const n=new Date(now);const t=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate(),h,m));if(t<=n)t.setUTCDate(t.getUTCDate()+1);return t.toISOString();}',
  diffKeys:'function diffKeys(a,b){const s=x=>x.sort();return {added:s(Object.keys(b).filter(k=>!(k in a))),removed:s(Object.keys(a).filter(k=>!(k in b))),changed:s(Object.keys(a).filter(k=>k in b&&JSON.stringify(a[k])!==JSON.stringify(b[k])))};}',
  countDiff:'function countDiff(p){let added=0,removed=0;for(const l of p.split("\\n")){if(l.startsWith("+++")||l.startsWith("---"))continue;if(l.startsWith("+"))added++;else if(l.startsWith("-"))removed++;}return {added,removed};}',
  compareVersions:'function compareVersions(a,b){const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const p=x[i]||0,q=y[i]||0;if(p!==q)return p>q?1:-1;}return 0;}',
  parseSize:'function parseSize(s){const m=/^\\s*(\\d+(?:\\.\\d+)?)\\s*(b|kb|mb|gb|tb)\\s*$/i.exec(s);if(!m)return null;return Math.round(+m[1]*{b:1,kb:1e3,mb:1e6,gb:1e9,tb:1e12}[m[2].toLowerCase()]);}',
  humanBytes:'function humanBytes(n){if(n<1000)return n+" B";const u=["KB","MB","GB","TB"];let v=n/1000,i=0;while(v>=1000&&i<u.length-1){v/=1000;i++;}return (v<10?v.toFixed(1):String(Math.round(v)))+" "+u[i];}',
  allowed:'function allowed(t,now,max,w){return t.filter(x=>x>now-w&&x<=now).length<max;}',
  sanitizeName:'function sanitizeName(s,n){const t=s.replace(/[^A-Za-z0-9 _.-]/g,"").replace(/ +/g," ").trim().slice(0,n).trim();return t||"file";}',
  levenshtein:'function levenshtein(a,b){const d=[...Array(a.length+1)].map((_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}',
  bestMatch:'function bestMatch(w,opts){const lev=(a,b)=>{const d=[...Array(a.length+1)].map((_,i)=>[i,...Array(b.length).fill(0)]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];};let best=null,bd=Infinity;for(const o of opts){const x=lev(w,o);if(x<bd){bd=x;best=o;}}return best;}',
  parseEnv:'function parseEnv(t){const o={};for(const l of t.split("\\n")){if(!l.trim()||l.startsWith("#"))continue;const i=l.indexOf("=");if(i<0)continue;const k=l.slice(0,i);if(!/^[A-Z_][A-Z0-9_]*$/.test(k))continue;o[k]=l.slice(i+1).replace(/^"(.*)"$/,"$1");}return o;}',
  mergeIntervals:'function mergeIntervals(l){const s=l.map(x=>[...x]).sort((a,b)=>a[0]-b[0]),o=[];for(const [a,b] of s){const z=o[o.length-1];if(z&&a<=z[1])z[1]=Math.max(z[1],b);else o.push([a,b]);}return o;}',
  freeSlots:'function freeSlots(busy,start,end){const s=[...busy].sort((x,y)=>x[0]-y[0]),o=[];let cur=start;for(const [a,b] of s){if(a>cur)o.push([cur,Math.min(a,end)]);cur=Math.max(cur,b);}if(cur<end)o.push([cur,end]);return o.filter(([x,y])=>y>x&&x<end);}',
  isDiscordId:'function isDiscordId(s){return typeof s==="string"&&/^[1-9]\\d{16,19}$/.test(s);}',
  pluralize:'function pluralize(n,w){if(n===1)return n+" "+w;if(/[^aeiou]y$/.test(w))return n+" "+w.slice(0,-1)+"ies";if(/(s|x|ch|sh)$/.test(w))return n+" "+w+"es";return n+" "+w+"s";}',
  percentile:'function percentile(a,p){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.ceil(p/100*s.length)-1];}',
  flatten:'function flatten(o,pre="",out={}){for(const [k,v] of Object.entries(o)){const key=pre?pre+"."+k:k;if(v&&typeof v==="object"&&!Array.isArray(v))flatten(v,key,out);else out[key]=v;}return out;}',
  truncateMiddle:'function truncateMiddle(s,max){if(s.length<=max)return s;const a=Math.ceil((max-1)/2),b=max-1-a;return s.slice(0,a)+"…"+(b?s.slice(-b):"");}',
};
test('exam: 30 code tasks, 20 fixes, 21 note questions, all well formed',()=>{
  assert.equal(code.length,30);assert.equal(fix.length,20);assert.equal(facts.length,21);
  assert.equal(new Set(code.map(c=>c.id)).size,30);
  for(const f of fix)assert.ok(code.some(c=>c.id===f.id),f.id);
  for(const q of facts){assert.ok(NOTES[q.notes],q.id);assert.ok(q.must.length);}
  assert.equal(facts.filter(q=>q.must.includes(UNKNOWN)).length,4,'four questions the notes do not answer');
});
test('every reference solution passes every hidden test',()=>{
  for(const c of code){const g=grade(c,REF[c.fn]);assert.equal(g.passed,c.tests.length,c.id+': '+JSON.stringify(g));}
});
test('every fix task starts broken and the reference fixes it',()=>{
  for(const f of fix){const c=code.find(x=>x.id===f.id);const g=grade(c,f.code);assert.ok(g.passed<c.tests.length,f.id+' bug does not fail any test');}
});
test('"unknown" answers are recognized and real answers are not mistaken for them',()=>{
  for(const a of ['The notes do not say.','That is not stated in the notes.',"I don't know from these notes.",'The notes don\'t mention a balance.'])assert.match(a,UNKNOWN,a);
  for(const a of ['Nightly learning runs at 02:30.','No, it only uses the local model.'])assert.doesNotMatch(a,UNKNOWN,a);
});
