'use strict';
// In Brain Home choose Trading, then Research intelligence. Check quote
// gaps, compare paper rules on shared exit days, review source coverage
// and track automatic rechecks. This private view can only read status.
const watch=require('./desk-research'),evidence=require('./desk-evidence');
const whole=(n,max=1500)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function pairs(board){
  const input=board.paired,base=board.rows.at(-1);
  if(!Array.isArray(input)||input.length!==8)return [];
  const result=[];
  for(const [i,v] of input.entries()){
    const row=board.rows[i];
    if(v?.id!==row.id||!whole(v.days,Math.min(row.days,base.days))||
       !whole(v.exits,Math.min(row.exits,v.days*3))||!whole(v.baseline,Math.min(base.exits,v.days*3))||
       v.exits<v.days||v.baseline<v.days)return [];
    const gap=!!(row.missing||base.missing);
    const ready=!gap&&v.days>=6&&v.exits>=10&&v.baseline>=10;
    if(v.state!==(gap?'gap':ready?'observed':'collecting')||gap&&v.days)return [];
    const out={name:watch.ruleNames[row.id],days:v.days,state:v.state,exits:v.exits,baseline:v.baseline};
    if(ready){
      if(!whole(v.ahead,v.days)||!whole(v.behind,v.days-v.ahead)||
        ![v.delta,v.withoutBest].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=144e8)||
        v.withoutBest*v.days>v.delta*(v.days-1)||
        (v.delta>v.withoutBest)!==!!v.ahead||
        v.days===row.days&&v.days===base.days&&v.delta!==row.stress-base.stress)return [];
      Object.assign(out,{ahead:v.ahead,behind:v.behind,delta:v.delta,withoutBest:v.withoutBest});
    }
    result.push(out);
  }
  return result;
}
function progress(l,now){
  // Older desks supply completed votes only. Discard incomplete or
  // inconsistent detail without hiding the original lock or gap count.
  const empty={};
  if(!l.rows.every(r=>whole(r.inProgress,l.pending))||l.rows.at(-1).inProgress!==l.pending)return empty;
  if(l.pending?(!whole(l.nextGrade,now+19*60000)||l.nextGrade<=now-60000||
     l.nextGrade>l.latest+19*60000||l.pending===1&&l.nextGrade!==l.latest+19*60000):l.nextGrade!==null)return empty;
  const labels={start:'No entry quote',end:'No exit quote',wide:'Wide opening spread',
    coverage:'Quote gap over 150s',invalid:'Invalid quote path',overdue:'Grading overdue',unknown:'Reason unavailable'};
  if(!l.gaps||typeof l.gaps!=='object'||Array.isArray(l.gaps))return empty;
  const gaps=[];
  for(const [key,n] of Object.entries(l.gaps)){
    if(!Object.hasOwn(labels,key)||!whole(n,l.missing)||!n)return empty;
    gaps.push({label:labels[key],n});
  }
  if(gaps.reduce((sum,g)=>sum+g.n,0)!==l.missing)return empty;
  return {gaps,ready:l.rows.filter(r=>r.inProgress).length,
    minutes:l.pending?Math.max(0,Math.ceil((l.nextGrade-now)/60000)):null};
}
// Optional session fields are counts only. A stale or inconsistent session
// must not impersonate today's coverage or suppress seven-day gap warnings.
function sessionCoverage(l,now){
  const s=l.session,date=new Date(now).toISOString().slice(0,10);
  if(s?.date!==date||!Array.isArray(s.rows)||s.rows.length!==l.rows.length||
    !whole(s.measured,l.measured)||!whole(s.missing,l.missing)||s.pending!==l.pending||
    (s.measured+s.pending+s.missing>0)!==(Math.floor(l.latest/86400000)===Math.floor(now/86400000)))return;
  const rows=[];
  for(const [i,week] of l.rows.entries()){
    const r=s.rows[i];
    if(r?.id!==week.id||!whole(r.eligible,Math.min(week.eligible,s.measured))||
      !whole(r.selected,Math.min(week.selected,r.eligible))||r.inProgress!==week.inProgress||
      week.eligible-r.eligible>l.measured-s.measured||week.selected-r.selected>week.eligible-r.eligible)return;
    rows.push({name:watch.ruleNames[r.id],eligible:r.eligible,selected:r.selected,inProgress:r.inProgress});
  }
  return {date,measured:s.measured,missing:s.missing,covered:rows.filter(r=>r.eligible).length,rows};
}
function observations(j,now=Date.now()){
  const d=j?.desk,s=d?.research,l=s?.ruleObservations;
  const ids=Object.keys(watch.ruleNames);
  if(j?.running!==true||d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||
    l?.version!==1||!Array.isArray(l.rows)||l.rows.length!==ids.length||
    !whole(l.latest,now)||now-l.latest>7*86400000||!whole(l.measured)||!whole(l.pending,3)||
    !whole(l.missing)||!whole(l.measured+l.pending+l.missing)||!l.measured&&!l.pending&&!l.missing)return null;
  const rows=[],control=l.rows.at(-1);
  const valid=(value,n)=>Number.isSafeInteger(value)&&value>=-10000*n&&value<=90000*n;
  for(const [i,id] of ids.entries()){
    const r=l.rows[i];
    if(r?.id!==id||!whole(r.eligible,l.measured)||!whole(r.selected,r.eligible)||
       id==='control'&&(r.eligible!==l.measured||r.selected!==l.measured))return null;
    const row={name:watch.ruleNames[id],eligible:r.eligible,selected:r.selected};
    if(!l.missing&&r.eligible){
      if(!whole(r.positive,r.selected)||!valid(r.stress,r.selected)||!valid(r.baseline,r.eligible)||
         !valid(r.baseline-r.stress,r.eligible-r.selected)||
         !valid(control.baseline-r.baseline,l.measured-r.eligible)||
         r.stress>r.positive*90000||r.stress<r.positive-10000*(r.selected-r.positive))return null;
      Object.assign(row,{positive:r.positive,stress:r.stress,delta:r.stress-r.baseline});
    }
    rows.push(row);
  }
  const detail=progress(l,now);
  if(detail.ready!=null&&l.session)detail.session=sessionCoverage(l,now);
  if(detail.ready!=null)rows.forEach((r,i)=>{r.inProgress=l.rows[i].inProgress;});
  const state=j.hardOff!==false||d.stopped!==false||s.enabled!==true||s.cryptoActive!==true?
    'Paused or unverified':s.active===true?'In session':'Between sessions';
  return {state,age:Math.floor((now-l.latest)/60000),measured:l.measured,pending:l.pending,missing:l.missing,rows,...detail};
}
function observationLine(j){
  const o=observations(j);
  return o?'Nine rules · observations only · '+o.measured+' complete · '+o.pending+' pending · '+o.missing+
    ' gaps · last sample '+o.age+'m ago'+(o.missing?' · scores withheld'+(o.gaps?.length?' · '+o.gaps.map(g=>g.label+' ×'+g.n).join(', '):''):'')+
    (o.minutes!=null?' · '+o.ready+'/9 with pending inputs · '+(o.minutes?'first grade in ~'+o.minutes+'m':'grading due'):'')+
    (o.session?'\nUS session '+o.session.date+' · '+o.session.covered+'/9 graded with inputs · '+o.session.measured+
      ' observations · '+o.session.missing+' gaps'+(o.session.covered===8?' · awaiting '+o.session.rows.find(r=>!r.eligible).name:''):''):'';
}
function snapshot(j){
  const d=j?.desk,s=d?.research;
  if(j?.running!==true||d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||!s)return null;
  const paused=j.hardOff!==false||d.stopped!==false||s.enabled!==true||s.cryptoActive!==true;
  const state=paused?'Paused or unverified':s.active===true?'In session':'Between sessions';
  const rules=watch.comparison(s).startsWith('Parallel paper tests since ')?s.parallel.rows.map(r=>({
    name:watch.ruleNames[r.id],exits:r.exits,wins:r.wins,missing:r.missing,
    state:r.missing?'Unpriced':r.holding?'Holding':r.pending?'Pending':r.blocked?watch.lockLabel(r):r.evaluated?'Idle':'Waiting',
    ...(r.missing?{gap:watch.gapReason(r)}:{}),stress:r.missing||!r.exits?null:r.stress,
    costs:watch.costs(r)
  })):[];
  const sources=watch.sources(s).map(({label,checks,ok,misses})=>({label,checks,ok,misses}));
  const quotes=paused?[]:evidence.live(s);
  const sessions=evidence.continuity(s)?s.continuity.sessions.map(r=>({date:r.date,
    checks:r.checks.map(c=>({symbol:c.symbol,state:c.state,longest:c.state==='missing'?null:c.longest,
      detail:evidence.gapDetail(c)}))})):[];
  const matched=watch.leaderboard(s).startsWith('Paper leaderboard')?pairs(s.standings):[];
  return {state,quotes,pulse:evidence.pulse(j),discovery:require('./desk-discovery').read(j),sessions,rules,matched,sources,validation:watch.validation(s),
    observations:observations(j),diagnostics:watch.diagnostics(s),
    stockGap:watch.simulation(s)?.gap||'',
    investigation:paused?'':watch.investigate(d),alerts:watch.concerns(d).slice(0,18),
    drills:s.selfTest?.passed===true?'Passed':s.selfTest?.passed===false?'Failed':'Unknown',
    windows:evidence.read(d,!paused).filter(r=>r.w).map(({symbol,w})=>({
      symbol,graded:w.graded,missing:w.first+w.last,pending:w.pending,skipped:w.skipped,invalid:w.invalid
    }))};
}
module.exports={snapshot,observationLine};
