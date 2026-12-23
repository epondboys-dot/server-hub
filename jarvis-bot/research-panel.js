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
function snapshot(j){
  const d=j?.desk,s=d?.research;
  if(j?.running!==true||d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||!s)return null;
  const paused=j.hardOff!==false||d.stopped!==false||s.enabled!==true||s.cryptoActive!==true;
  const state=paused?'Paused or unverified':s.active===true?'In session':'Between sessions';
  const rules=watch.comparison(s).startsWith('Parallel paper tests since ')?s.parallel.rows.map(r=>({
    name:watch.ruleNames[r.id],exits:r.exits,wins:r.wins,missing:r.missing,
    state:r.missing?'Unpriced':r.holding?'Holding':r.pending?'Pending':r.blocked?watch.lockLabel(r):r.evaluated?'Idle':'Waiting',
    stress:r.missing||!r.exits?null:r.stress
  })):[];
  const sources=watch.sources(s).map(({label,checks,ok,misses})=>({label,checks,ok,misses}));
  const quotes=paused?[]:evidence.live(s);
  const sessions=evidence.continuity(s)?s.continuity.sessions.map(r=>({date:r.date,
    checks:r.checks.map(c=>({symbol:c.symbol,state:c.state,longest:c.state==='missing'?null:c.longest,
      detail:evidence.gapDetail(c)}))})):[];
  const matched=watch.leaderboard(s).startsWith('Paper leaderboard')?pairs(s.standings):[];
  return {state,quotes,pulse:evidence.pulse(j),discovery:require('./desk-discovery').read(j),sessions,rules,matched,sources,validation:watch.validation(s),
    investigation:paused?'':watch.investigate(d),alerts:watch.concerns(d).slice(0,18),
    drills:s.selfTest?.passed===true?'Passed':s.selfTest?.passed===false?'Failed':'Unknown',
    windows:evidence.read(d,!paused).filter(r=>r.w).map(({symbol,w})=>({
      symbol,graded:w.graded,missing:w.first+w.last,pending:w.pending,skipped:w.skipped,invalid:w.invalid
    }))};
}
module.exports={snapshot};
