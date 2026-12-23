'use strict';
// Translate only bounded evidence from the existing paper status snapshot.
const core=['AAPL','SPY','QQQ'];
const count=(n,max=500)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function windows(w,symbol){
  if(!w)return null;
  const fields=[w.graded,w.pending,w.missingStart,w.missingEnd,w.skipped,w.invalid];
  if(!fields.every(n=>count(n))||fields.reduce((n,a)=>n+a,0)>500)return null;
  const keys=symbol==='AAPL'?['news','discussion','filings']:['news','discussion'];
  if(!keys.every(k=>count(w.matched?.[k],Math.floor(w.graded/2))))return null;
  return {graded:w.graded,pending:w.pending,first:w.missingStart,last:w.missingEnd,skipped:w.skipped,
    invalid:w.invalid,groups:keys.map(k=>w.matched[k])};
}
function timing(c){
  if(!c||!count(c.samples,64)||!count(c.gaps,Math.max(0,c.samples-1))||
    !count(c.spanSeconds,3600)||!count(c.longestSeconds,c.spanSeconds)||
    (c.samples<2)!==(c.spanSeconds===0)||!!c.gaps!==(c.longestSeconds>150)||
    c.gaps*150>c.spanSeconds||c.samples>=2&&!c.longestSeconds||
    (c.samples?!count(c.ageSeconds,3600)||c.ageSeconds+c.spanSeconds>3601:c.ageSeconds!==null))return null;
  return {samples:c.samples,age:c.ageSeconds,gaps:c.gaps,longest:c.longestSeconds};
}
function read(d,active=true){
  const s=d?.research;
  if(d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||!Array.isArray(s?.feeds)||s.feeds.length>6)return [];
  const rows=[];
  for(const symbol of core){
    const matches=s.feeds.filter(f=>f?.symbol===symbol);
    if(matches.length!==1)continue;
    const f=matches[0],w=windows(f.windows,symbol);
    const c=active&&s.enabled===true&&s.active===true&&d.stopped===false?timing(f.cadence):null;
    if(w||c)rows.push({symbol,w,c});
  }
  return rows;
}
function gapDetail(r){
  if(!['gap','stale'].includes(r?.state)||!count(r.longest,23400)||r.longest<=150||
     !count(r.gapCount,999)||!r.gapCount||
     (r.samples!==undefined&&(!count(r.samples,1000)||r.gapCount>=r.samples))||
     !count(r.spacingMs,23400000)||!r.spacingMs||!count(r.ageMs,90000)||
     Math.ceil((r.spacingMs+r.ageMs)/1000)!==r.longest)return '';
  return r.gapCount+' over 150s · longest interval '+(r.spacingMs/1000)+'s between quote times + '+
    (r.ageMs/1000)+'s quote age at check';
}
function continuity(s){
  const v=s?.continuity;
  if(!Array.isArray(v?.sessions)||v.sessions.length!==2||!count(v.covered,2))return '';
  let previous=Infinity,covered=0;
  const problems=new Set();
  for(const day of v.sessions){
    if(typeof day?.date!=='string'||!/^202[67]-\d\d-\d\d$/.test(day.date)||
       !Array.isArray(day.checks)||day.checks.length!==3)return '';
    const at=Date.parse(day.date);
    if(!Number.isFinite(at)||at>=previous||new Date(at).toISOString().slice(0,10)!==day.date)return '';
    previous=at;
    let clear=true;
    for(const [i,c] of day.checks.entries()){
      if(c?.symbol!==core[i]||!['covered','partial','gap','missing','invalid'].includes(c.state))return '';
      if(c.state!=='missing'&&(!count(c.longest,23400)||!c.longest||
        c.state!=='invalid'&&(c.state==='gap')!==(c.longest>150)))return '';
      if(c.state!=='covered'){clear=false;problems.add(c.symbol+' '+c.state);}
    }
    if(clear)covered++;
  }
  if(covered!==v.covered)return '';
  return 'Quote review · '+covered+'/2 completed sessions covered · '+(problems.size?
    [...problems].slice(0,3).join(', '):'inspect original gaps and Stop drills')+'. Locks unchanged.';
}
function live(s){
  const rows=s?.continuity?.live;
  if(s?.active!==true||!Array.isArray(rows)||rows.length!==core.length)return [];
  const result=[];
  for(const [i,r] of rows.entries()){
    if(r?.symbol!==core[i])return [];
    const {symbol,state,samples,age,longest,rechecks}=r;
    if(state==='missing'){result.push({symbol,state});continue;}
    if(!['tracking','gap','invalid','stale','partial'].includes(state)||
       !count(samples,1000)||!samples||!count(age,23400)||!count(longest,23400)||
       (samples===1)!==(longest===0)||state!=='invalid'&&(state==='stale')!==(age>150)||
       ['tracking','partial'].includes(state)&&longest>150||state==='gap'&&longest<=150||
       rechecks!==null&&(state!=='gap'||!count(rechecks,3)||rechecks>=samples))return [];
    const detail=gapDetail(r);
    result.push({symbol,state,samples,age,longest,rechecks,...(detail?{detail}:{})});
  }
  return result;
}
// This is the last poll pair in this Desk process. It cannot verify the
// sandbox account, repair an older exit or authorize an entry.
function pulse(j){
  const d=j?.desk,s=d?.research,rows=s?.pulse;
  if(j?.running!==true||j.hardOff!==false||d?.mode!=='paper'||d.stopped!==false||
    d.reader!=='webull'||d.stockSource!=='webull'||s?.enabled!==true||
    s.active!==true||s.cryptoActive!==true||!Array.isArray(rows)||rows.length!==core.length)return [];
  const result=[];
  for(const [i,r] of rows.entries()){
    if(r?.symbol!==core[i])return [];
    const {symbol,state,age,interval}=r;
    if(!['waiting','checking','unavailable','repeat','stale','first','advancing'].includes(state))return [];
    if(['first','repeat','advancing'].includes(state)?!count(age,90):age!==undefined)return [];
    if(state==='advancing'?(!interval||!count(interval,150)):interval!==undefined)return [];
    const recovery=state==='unavailable'&&count(r.recheck,60)?{recheck:r.recheck}:{};
    result.push({symbol,state,age,interval,...recovery});
  }
  return result;
}
function pulseLine(j){
  const rows=pulse(j);
  if(!rows.length)return '';
  return 'Webull quote pairs · '+rows.filter(r=>r.state==='advancing').length+'/3 advancing · '+
    rows.map(r=>r.symbol+' '+(r.state==='advancing'?r.age+'s old':
      r.recheck!=null?'recheck in '+r.recheck+'s':r.state)).join(' · ');
}
function research(d,active=true){
  const rows=read(d,active),lines=[];
  if(d?.mode==='paper'&&d.reader==='webull'&&d.stockSource==='webull'){
    const note=continuity(d.research);
    if(note)lines.push(note);
    const current=active&&d.stopped===false?live(d.research):[];
    if(current.length)lines.push('This session · distinct quotes / age · '+current.map(r=>r.symbol+' '+
      (r.samples?r.samples+' / '+r.age+'s '+r.state:'missing')).join(' · '));
    const worst=current.filter(r=>r.detail).sort((a,b)=>b.longest-a.longest)[0];
    if(worst)lines.push(worst.symbol+' · '+worst.detail);
  }
  const issues=rows.filter(({c})=>c&&(!c.samples||c.age>90||c.gaps));
  if(issues.length)lines.push('Paper quotes · past hour · '+issues.map(({symbol,c})=>symbol+' '+
    (c.samples?c.age+'s old'+(c.gaps?', '+c.gaps+' gap'+(c.gaps===1?'':'s')+' over 150s':''):'no samples')).join(' · '));
  const results=rows.filter(r=>r.w);
  if(results.length){
    const sum=k=>results.reduce((n,{w})=>n+w[k],0);
    lines.push('Source windows · '+results.map(r=>r.symbol).join('/')+' · up to 7 days · '+sum('graded')+' measured · '+sum('pending')+
      ' pending · missing first '+sum('first')+' / later '+sum('last')+' · skipped '+sum('skipped')+
      (sum('invalid')?' · invalid '+sum('invalid'):''));
  }
  return lines;
}
function ticker(d,symbol){
  const row=read(d).find(r=>r.symbol===symbol);
  if(!row)return '';
  const {w,c}=row,lines=[];
  if(w)lines.push('Scheduled windows · '+w.graded+' measured · '+w.pending+' pending · '+(w.first+w.last)+
    ' missing · matched groups for news '+w.groups[0]+', Hacker News '+w.groups[1]+
    (symbol==='AAPL'?', Apple SEC '+w.groups[2]:'')+'.');
  if(c)lines.push(c.samples?'Paper quotes · latest '+c.age+'s old · '+c.samples+
    ' distinct times · '+c.gaps+' gap'+(c.gaps===1?'':'s')+' over 150s in the past hour.':'No paper quotes in the past hour.');
  return lines.join('\n');
}
function sizing(d){
  const p=d?.research?.parallel;
  if(d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||!Array.isArray(p?.rows))return '';
  const valid=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e8;
  const lines=[];
  for(const r of p.rows){
    const trial=r?.paired?.sizing;
    if(!trial||r.missing||r.holding||!Array.isArray(trial.groups))continue;
    const g=trial.groups[0];
    if(g?.label!=='All'||!g.count||!count(g.count,24)||!count(g.reduced,g.count)||
      !count(trial.excluded,24)||g.count+trial.excluded!==r.paired.count||!count(r.paired.count,r.exits)||
      !count(g.average,5000)||!g.average||!count(r.exits,24)||
      ![g.base,g.constant,g.adaptive].every(a=>valid(a?.net)&&valid(a.stress)&&valid(a.worst)&&
        a.stress<=a.net&&a.worst*g.count<=a.net)||
      (g.count===r.exits&&(g.base.net!==r.net||g.base.stress!==r.stress)))continue;
    lines.push({count:g.count,reduced:g.reduced});
  }
  return lines.length?'Size comparison · '+lines.length+' rule'+(lines.length===1?'':'s')+' · '+lines.reduce((n,g)=>n+g.reduced,0)+
    ' smaller of '+lines.reduce((n,g)=>n+g.count,0)+' paired exits · rules can overlap.':'';
}
// Current session only. Don't turn a historical interval or an overnight
// absence into an outage. Require an existing timestamp for the age test.
function stale(d){
  if(d?.research?.cryptoActive!==true)return [];
  return read(d).filter(({c})=>c&&c.samples&&c.age>150).map(({symbol})=>symbol);
}
// A single HQ post must leave room for gap/lock notices even when all
// nine study rows and source diagnostics are present. Brain keeps full text.
function compact(text){
  if(text.length<=1850)return text;
  const lines=text.split('\n'),start=lines.findIndex(l=>l.startsWith('Parallel paper tests since '));
  if(start>=0){
    const rules=lines.slice(start+1,start+10);
    if(rules.length===9&&rules.every(r=>r.includes(' evaluated of '))){
      // Put locked lanes first. The detailed dollar columns stay in Brain.
      const brief=rules.map(r=>{
        const parts=r.split(' · '),flags=parts.slice(3).filter(v=>!v.includes('$'));
        return {urgent:/locked|unpriced|pending|holding|loss limit/i.test(r),
          line:[parts[0],parts[2],...flags].filter(Boolean).join(' · ')};
      }).sort((a,b)=>Number(b.urgent)-Number(a.urgent));
      lines.splice(start,10,'Nine paper rules · wins/exits',...brief.map(r=>r.line));
      // Keep activity and locks ahead of long coverage breakdowns. A new
      // scanner report must not push an unpriced rule out of the HQ reply.
      if(lines.includes('Discovery · observations only')){
        const group=lines.splice(start,10);
        lines.splice(lines.indexOf('Discovery · observations only')+3,0,...group);
      }
    }
  }
  const footer='See Trading → Research status for the full report.';
  let reply='';
  for(const line of lines){
    if(reply.length+line.length+1+footer.length>1850)break;
    reply+=line+'\n';
  }
  return reply+footer;
}
module.exports={research,ticker,sizing,stale,compact,continuity,read,live,gapDetail,pulse,pulseLine};
