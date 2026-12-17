'use strict';
require('./isolate-home');
// The hard tier must be right too: every reference solution passes every hidden test through the real sandbox.
const test=require('node:test'),assert=require('node:assert/strict');
const hard=require('../exam-hard');
const {grade}=require('../model-exam');
const REF={
  cronMatch:`function cronMatch(expr,iso){const d=new Date(iso),f=expr.trim().split(/\\s+/);const vals=[d.getUTCMinutes(),d.getUTCHours(),d.getUTCDate(),d.getUTCMonth()+1,d.getUTCDay()];const lims=[[0,59],[0,23],[1,31],[1,12],[0,7]];
    const m=i=>f[i].split(',').some(part=>{const [r,st]=part.split('/');const step=st?+st:1;let a,b;if(r==='*'){a=lims[i][0];b=lims[i][1];}else if(r.includes('-')){[a,b]=r.split('-').map(Number);}else{a=b=+r;if(st)b=lims[i][1];}for(let x=a;x<=b;x+=step)if(x===vals[i]||(i===4&&x===7&&vals[i]===0))return true;return false;});
    if(!(m(0)&&m(1)&&m(3)))return false;return f[2]!=='*'&&f[4]!=='*'?m(2)||m(4):m(2)&&m(4);}`,
  evalExpr:`function evalExpr(s){const toks=[];const re=/(\\d+(?:\\.\\d+)?|[-+*/()])/y;let pos=0;while(pos<s.length){if(/\\s/.test(s[pos])){pos++;continue;}re.lastIndex=pos;const m=re.exec(s);if(!m)throw new Error('bad');toks.push(m[1]);pos=re.lastIndex;}
    let k=0;const peek=()=>toks[k],next=()=>toks[k++];
    function sum(){let v=prod();while(peek()==='+'||peek()==='-'){const op=next(),r=prod();v=op==='+'?v+r:v-r;}return v;}
    function prod(){let v=unit();while(peek()==='*'||peek()==='/'){const op=next(),r=unit();if(op==='/'){if(r===0)throw new Error('div0');v/=r;}else v*=r;}return v;}
    function unit(){const x=next();if(x===undefined)throw new Error('end');if(x==='-')return -unit();if(x==='('){const v=sum();if(next()!==')')throw new Error('paren');return v;}if(/^\\d/.test(x))return +x;throw new Error('tok');}
    const v=sum();if(k!==toks.length)throw new Error('extra');return v;}`,
  globMatch:`function globMatch(pattern,path){const segs=pattern.split('/');let re='';segs.forEach((seg,i)=>{const last=i===segs.length-1;if(seg==='**')re+=last?'(?:[^/]+(?:/[^/]+)*)?':'(?:[^/]+/)*';else re+=seg.replace(/[.+^$\{}()|[\\]\\\\]/g,'\\\\$&').replace(/\\*/g,'[^/]*').replace(/\\?/g,'[^/]')+(last?'':'/');});return new RegExp('^'+re+'$').test(path);}`,
  parseCsvLine:`function parseCsvLine(line){const out=[];let i=0;while(true){if(line[i]==='"'){let v='';i++;while(true){if(i>=line.length)throw new Error('open');if(line[i]==='"'){if(line[i+1]==='"'){v+='"';i+=2;continue;}i++;break;}v+=line[i++];}if(i<line.length&&line[i]!==',')throw new Error('after');out.push(v);}else{let j=line.indexOf(',',i);if(j<0)j=line.length;out.push(line.slice(i,j));i=j;}if(i>=line.length)break;i++;if(i===line.length){out.push('');break;}}return out;}`,
  normalizePath:`function normalizePath(p){const abs=p.startsWith('/'),out=[];for(const s of p.split('/')){if(!s||s==='.')continue;if(s==='..'){if(out.length&&out[out.length-1]!=='..')out.pop();else if(!abs)out.push('..');}else out.push(s);}return ((abs?'/':'')+out.join('/'))||'.';}`,
  topoSort:`function topoSort(deps){const nodes=new Set(Object.keys(deps));for(const d of Object.values(deps))for(const x of d)nodes.add(x);const out=[];while(out.length<nodes.size){const ready=[...nodes].filter(n=>!out.includes(n)&&(deps[n]||[]).every(x=>out.includes(x))).sort();if(!ready.length)throw new Error('cycle');out.push(ready[0]);}return out;}`,
  semverSatisfies:`function semverSatisfies(v,range){const P=s=>s.split('.').map(Number);const cmp=(a,b)=>{for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1;return 0;};const x=P(v);return range.trim().split(/\\s+/).every(c=>{const m=/^(\\^|~|>=|<=|>|<|=)?(\\d+\\.\\d+\\.\\d+)$/.exec(c);if(!m)throw new Error('bad');const op=m[1]||'=',y=P(m[2]),r=cmp(x,y);if(op==='=')return r===0;if(op==='>')return r>0;if(op==='>=')return r>=0;if(op==='<')return r<0;if(op==='<=')return r<=0;if(r<0)return false;if(op==='~')return x[0]===y[0]&&x[1]===y[1];return y[0]===0?x[0]===0&&x[1]===y[1]:x[0]===y[0];});}`,
  wrapText:`function wrapText(s,width){const words=s.split(/\\s+/).filter(Boolean),lines=[];let cur='';for(let w of words){if(w.length>width){if(cur){lines.push(cur);cur='';}while(w.length>width){lines.push(w.slice(0,width));w=w.slice(width);}cur=w;continue;}if(!cur)cur=w;else if(cur.length+1+w.length<=width)cur+=' '+w;else{lines.push(cur);cur=w;}}if(cur)lines.push(cur);return lines.join('\\n');}`,
  lruTrace:`function lruTrace(cap,ops){const m=new Map(),out=[];for(const [op,k,v] of ops){if(op==='get'){if(m.has(k)){const x=m.get(k);m.delete(k);m.set(k,x);out.push(x);}else out.push(null);}else{m.delete(k);m.set(k,v);if(m.size>cap)m.delete(m.keys().next().value);}}return out;}`,
  parseDuration:`function parseDuration(s){const t=String(s).replace(/\\s+/g,'');if(!t)throw new Error('empty');const re=/(\\d+(?:\\.\\d+)?)(ms|d|h|m|s)/y,mult={ms:1,s:1e3,m:6e4,h:36e5,d:864e5};let pos=0,total=0;while(pos<t.length){re.lastIndex=pos;const m=re.exec(t);if(!m)throw new Error('bad');total+=parseFloat(m[1])*mult[m[2]];pos=re.lastIndex;}return Math.round(total);}`,
  isoWeek:`function isoWeek(iso){const d=new Date(iso.slice(0,10)+'T00:00:00Z');const day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day+3);const year=d.getUTCFullYear();const jan4=new Date(Date.UTC(year,0,4));const w=1+Math.round(((d-jan4)/864e5-3+((jan4.getUTCDay()+6)%7))/7);return year+'-W'+String(w).padStart(2,'0');}`,
  splitCommands:`function splitCommands(text){const s=String(text),out=[];let cur='',code=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='\`'){code=!code;cur+=c;continue;}if(!code){if(c===';'||c==='\\n'){out.push(cur);cur='';continue;}if(/^ then $/i.test(s.slice(i,i+6))){out.push(cur);cur='';i+=5;continue;}}cur+=c;}out.push(cur);return out.map(x=>x.trim()).filter(Boolean);}`,
};
test('hard tier: 12 tasks, every reference passes every hidden test',()=>{
  assert.equal(hard.length,12);
  for(const c of hard){assert.ok(REF[c.fn],c.fn);const g=grade(c,REF[c.fn]);assert.equal(g.passed,c.tests.length,c.id+': '+JSON.stringify(g));}
});
test('the evaluator task refuses eval and Function shortcuts',()=>{
  const c=hard.find(h=>h.id==='eval-expr');
  assert.match(grade(c,'function evalExpr(s){return eval(s)}').error,/forbidden/);
  assert.match(grade(c,'function evalExpr(s){return Function("return "+s)()}').error,/forbidden/);
  assert.equal(grade(c,REF.evalExpr).error,undefined,'a function named evalExpr is fine');
});
