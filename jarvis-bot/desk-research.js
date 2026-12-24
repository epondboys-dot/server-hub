'use strict';
// Paper research health comes from the existing read-only desk status reply.
// Count provider responses separately from searches that found stories.
const labels={news:'News',discussion:'Discussion',Coinbase:'Coinbase',Bitstamp:'Bitstamp',
  comparison:'Aligned pairs',depth:'Recent Webull depth',bars:'Recent minute bars',halts:'Nasdaq halts',filings:'Fresh SEC checks'};
function count(n){return Number.isSafeInteger(n)&&n>=0&&n<=1500;}
const researchOnly=['MSFT','NVDA','IWM'];
const stockNames=['AAPL','SPY','QQQ',...researchOnly];
function expanded(report){
  const rows=[];
  for(const symbol of researchOnly){
    const v=report?.expanded?.[symbol];
    if(!v||![v.recent,v.checks,v.failed,v.halts,v.news,v.discussion].every(count)||!v.checks||
      v.recent+v.failed>v.checks||[v.halts,v.news,v.discussion].some(n=>n>v.checks))continue;
    rows.push(symbol+' '+v.recent+'/'+v.checks+' recent, '+v.failed+' failed');
  }
  return rows.length?'Extra research only · '+rows.join(' · '):'';
}
function sources(s){
  const rows=[];
  for(const [id,label] of Object.entries(labels)){
    const v=s?.report?.sources?.[id];
    if(!v||![v.ok,v.checks,v.misses].every(count)||v.checks<1||v.ok+v.misses>v.checks)continue;
    rows.push({id,label,ok:v.ok,checks:v.checks,misses:v.misses});
  }
  return rows;
}
function sec(d){
  return ['unconfigured','paused','enabled','pending','fresh','stale','failed'].includes(d.sec)?d.sec:'unknown';
}
function secReport(d,et){
  const state=sec(d);
  const labels={network:'connection or timeout',timeout:'request timed out',dns:'name lookup failed',limited:'rate limited',denied:'access denied',
    provider:'SEC service error',http:'HTTP request rejected',body:'response incomplete or too large',
    json:'unreadable response',metadata:'invalid filing metadata',storage:'local storage error'};
  const result=state==='failed'&&typeof d.secFailure==='string'&&Object.hasOwn(labels,d.secFailure)
    ? state+' · '+labels[d.secFailure] : state;
  const t=d.secTiming;
  if(!t||!et||!['pending','failed','stale','fresh','enabled'].includes(state))return result;
  const valid=n=>Number.isSafeInteger(n)&&n>=Date.UTC(2020,0)&&n<Date.UTC(2100,0);
  return [result,valid(t.last)&&'last success '+et(t.last)+' ET',
    t.reading===true?'checking now':valid(t.due)&&'check due '+et(t.due)+' ET'].filter(Boolean).join(' · ');
}
function gapReason(v){
  if(!v.missing)return '';
  const labels={coverage:'quote gap over 150s',deadline:'exit deadline exceeded',inactive:'eligibility or day changed',
    clock:'clock moved backward',calculation:'invalid calculation',interrupted:'study interrupted'};
  if(v.gap==='coverage'&&Number.isSafeInteger(v.gapSeconds)&&v.gapSeconds>150&&v.gapSeconds<=604800){
    const states={checking:'request in flight',waiting:'waiting for first quote',unchanged:'unchanged quote',
      repeat:'repeated timestamp',stale:'stale quote',unavailable:'quote unavailable',
      beforeEntry:'quote predates hold',late:'new quote arrived too late'};
    const detail=typeof v.gapState==='string'&&Object.hasOwn(states,v.gapState)?' · at detection '+states[v.gapState]:'';
    return 'quote gap '+v.gapSeconds+'s (limit 150s)'+detail;
  }
  return typeof v.gap==='string'&&Object.hasOwn(labels,v.gap)?labels[v.gap]:'cause unrecorded';
}
function lockLabel(r){
  if(r?.missing)return 'Unpriced exit';
  if(!r?.blocked)return '';
  const labels={dailyCount:'Daily example limit',dailyLoss:'Daily loss limit',studyLoss:'Study loss limit'};
  return typeof r.blockReason==='string'&&Object.hasOwn(labels,r.blockReason)?labels[r.blockReason]:'Locked';
}
function simulation(s,includeNet=true){
  const v=s?.shadow;
  if(v==null)return null; // No observation yet, or an older desk.
  const invalid={text:'Stock simulation unavailable',warning:'stock simulation unavailable'};
  if(![v.checks,v.signals,v.entries,v.exits,v.stops,v.expired,v.missing].every(count)||
    ![v.pending,v.holding,v.blocked].every(x=>typeof x==='boolean')||v.pending&&v.holding||
    v.signals>v.checks||v.signals!==v.entries+v.expired+Number(v.pending)||
    v.entries!==v.exits+v.missing+Number(v.holding)||v.stops>v.exits)return invalid;
  const status=v.holding?'holding':v.pending?'waiting for next quote':v.blocked?'new signals locked · '+lockLabel(v):'';
  const reason=['Insufficient time','Halt or missing halt check','Missing recent session data',
    'Outside study rule','Missing or wide book','Signal canceled','Observation gap during hold',
    'Signal canceled for quote continuity','Simulated loss exit','Simulated time exit'].includes(v.last)?v.last:'';
  const text=['Stock simulation only',v.checks+' checks',v.signals+' signals',v.entries+' entries',
    v.exits+' exits',v.stops+' stops',v.expired+' canceled',v.missing+' unpriced',status,reason,gapReason(v)].filter(Boolean).join(' · ');
  const result=includeNet&&v.exits&&!v.missing&&Number.isSafeInteger(v.netCents)&&Math.abs(v.netCents)<=1e8?
    ' · closed net $'+(v.netCents/100).toFixed(2):'';
  return {text:text+result,warning:v.missing?'unpriced stock simulations '+v.missing:'',gap:gapReason(v)};
}
const ruleNames={trend:'Trend',pullback:'Pullback',breakout:'Opening breakout',vwap:'VWAP reclaim',
  reversion:'Mean reversion',news:'News momentum',adaptive:'Regime switch',agreement:'Agreement',control:'No filter'};
function studyActivity(s){
  if(typeof s?.busy!=='boolean')return null;
  const rows=[];
  if(s.shadow!==null)rows.push(s.shadow);
  if(s.parallel!==null){
    const v=s.parallel,ids=Object.keys(ruleNames);
    if(v?.unavailable||!Array.isArray(v?.rows)||v.rows.length!==ids.length||
       ids.some((id,i)=>v.rows[i]?.id!==id))return null;
    rows.push(...v.rows);
  }
  if(rows.some(r=>!r||r.unavailable||typeof r.pending!=='boolean'||typeof r.holding!=='boolean'))return null;
  return {busy:s.busy,holds:rows.filter(r=>r.holding).length,signals:rows.filter(r=>r.pending).length};
}
// Independently verify all ranks and differences before displaying any.
function leaderboard(s){
  const v=s?.standings;
  if(v==null)return '';
  const invalid='Strategy leaderboard unavailable · check comparison records';
  const ids=Object.keys(ruleNames),day=86400000;
  const money=n=>Number.isSafeInteger(n)&&Math.abs(n)<=72e8;
  if(v.state!=='observed'||v.minDays!==6||v.minExits!==10||!count(v.windows)||!v.windows||v.windows>9||
    ![v.from,v.before].every(n=>Number.isSafeInteger(n)&&n>=1e12&&n<=1e13)||
    v.before%day||v.from>=v.before+day||!Array.isArray(v.rows)||v.rows.length!==ids.length)return invalid;
  for(const [i,r] of v.rows.entries()){
    if(r?.id!==ids[i]||![r.days,r.exits,r.missing].every(count)||r.days>8*v.windows||
      r.days>Math.ceil((v.before-v.from)/day)||r.exits<r.days||r.exits>3*r.days||
      ![r.net,r.stress,r.drawdown].every(money)||r.stress>r.net||r.drawdown<Math.max(0,-r.net)||
      (!r.exits&&(r.net||r.stress||r.drawdown)))return invalid;
  }
  const ready=r=>!r.missing&&r.days>=6&&r.exits>=10;
  const control=v.rows.at(-1);
  const eligible=v.rows.filter(r=>r!==control&&ready(control)&&ready(r));
  for(const r of v.rows){
    const rank=eligible.includes(r)?1+eligible.filter(other=>other.stress>r.stress).length:null;
    if(r.rank!==rank||r.delta!==(rank?r.stress-control.stress:null))return invalid;
  }
  const lines=['Paper leaderboard · prior days only · 2× costs · '+eligible.length+' ranked',
    'Rule and No filter each need 6 exit days and 10 exits. Gaps exclude a row.'];
  const dollars=n=>'$'+(n/100).toFixed(2);
  for(const r of [...v.rows].sort((a,b)=>(a.rank??99)-(b.rank??99))){
    const value=r.missing?'gap':r.rank?dollars(r.stress)+' · '+dollars(r.delta)+' vs baseline':
      r===control&&ready(r)?dollars(r.stress)+' baseline':ready(r)?'waiting for baseline':'collecting';
    lines.push((r.rank?'#'+r.rank+' ':'')+ruleNames[r.id]+' · '+r.days+'d / '+r.exits+' exits · '+value);
  }
  return lines.join('\n');
}
// Only compare paths that have paired observations. The base is the net
// on that subset, which need not equal the net for all exits.
function costs(r){
  const p=r?.paired;
  if(!p||r.missing||!count(p.count)||!p.count||p.count>Math.min(24,r.exits)||
    ![p.gross,p.base,p.stress].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e8)||
    p.gross<p.base||p.base<p.stress||!count(p.grossWins)||p.grossWins>p.count||
    !count(p.costFlips)||p.costFlips>p.grossWins||
    p.grossWins-p.costFlips>r.wins||p.count-(p.grossWins-p.costFlips)>r.exits-r.wins||
    (!p.grossWins&&p.gross>0)||(p.grossWins===p.count&&p.gross<p.count)||
    (p.count===r.exits&&(p.base!==r.net||p.stress!==r.stress)))return null;
  return {count:p.count,gross:p.gross,base:p.base,grossWins:p.grossWins,flips:p.costFlips};
}
function diagnostics(s){
  const lines=[],issues=s?.report?.newsIssues,news=sources(s).find(r=>r.id==='news');
  const allowed=['throttled','denied','provider','http','oversize','format','timeout','network','items','unknown'];
  if(news&&issues&&typeof issues==='object'&&!Array.isArray(issues)){
    const entries=Object.entries(issues);
    if(entries.length&&entries.every(([k,n])=>allowed.includes(k)&&count(n)&&n>0)&&
       entries.reduce((a,[,n])=>a+n,0)<=news.checks-news.ok)
      lines.push('News misses since diagnostics began · '+entries.map(([k,n])=>k+' ×'+n).join(', '));
  }
  const x=s?.expandedStudy;
  if(x&&[x.measured,x.pending,x.missing].every(count)&&x.pending<=3&&x.measured+x.missing<=503)
    lines.push('MSFT, NVDA and IWM · 7 days · '+x.measured+' measured · '+x.pending+' pending · '+
      x.missing+' gaps · bar observations only'+(x.missing?' · estimates withheld':''));
  return lines;
}
function comparison(s){
  const v=s?.parallel;
  if(v==null)return '';
  const invalid='Parallel study unavailable · check comparison records';
  const money=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e8;
  const usd=n=>'$'+(n/100).toFixed(2);
  const ids=Object.keys(ruleNames);
  if(v.unavailable||!Number.isSafeInteger(v.from)||v.from<1e12||v.from>1e13||
     !Array.isArray(v.rows)||v.rows.length!==ids.length)return invalid;
  const since=new Date(v.from).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const lines=['Parallel paper tests since '+since+' ET · wins/exits · closed net / double costs / max drawdown'];
  for(const [i,r] of v.rows.entries()){
    if(r?.id!==ids[i]||simulation({shadow:r}).text==='Stock simulation unavailable'||
      ![r.evaluated,r.wins].every(count)||r.signals>r.evaluated||r.evaluated>r.checks||r.wins>r.exits||
      ![r.net,r.stress,r.drawdown].every(money)||r.stress>r.net||r.drawdown<Math.max(0,-r.net)||
      (!r.exits&&(r.net||r.stress||r.drawdown)))return invalid;
    const value=r.missing?r.missing+' unpriced · incomplete':r.exits?
      r.wins+'/'+r.exits+' · '+[r.net,r.stress,r.drawdown].map(usd).join(' / '):
      r.evaluated?'no exits':'awaiting inputs';
    const state=r.holding?'holding':r.pending?'pending':r.blocked?(r.missing?'locked':lockLabel(r)):'';
    const checks=r.evaluated+' evaluated of '+r.checks;
    const detail=r.id==='breakout'&&!r.evaluated?'opening window only':gapReason(r);
    lines.push([ruleNames[r.id],checks,value,state,detail].filter(Boolean).join(' · '));
  }
  const pairs=v.rows.map(costs).filter(Boolean);
  if(pairs.length){
    const sum=k=>pairs.reduce((a,p)=>a+p[k],0);
    lines.push('Paired exits · '+sum('count')+' of '+v.rows.reduce((a,r)=>a+r.exits,0)+
      ' · before added costs '+usd(sum('gross'))+' · after '+usd(sum('base'))+
      ' · '+sum('flips')+' of '+sum('grossWins')+' gross wins erased · rules can overlap');
  }
  return lines.join('\n');
}
// Never copy provider strings, account values or model output into the Brain.
function audit(s,detail=false){
  const a=s?.audit;
  if(a==null)return '';
  const incomplete='Simulation history incomplete · estimates withheld';
  const money=n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000000;
  const usd=n=>'$'+(n/100).toFixed(2);
  if(!['collecting','sample'].includes(a.state)||!count(a.days)||a.days>72||
     !count(a.closed)||a.closed<a.days||a.closed>3*a.days||
     !money(a.net)||!money(a.stress)||a.stress>a.net||
     (!a.days&&(a.net!==0||a.stress!==0))||(a.days>=6)!==(a.state==='sample'))return incomplete;
  const basics='Local simulation · '+a.closed+' exits over '+a.days+' prior days'+
    (a.closed?' · net '+usd(a.net)+' · at double costs '+usd(a.stress):'');
  if(a.state==='collecting')return basics+' · need 6 days with exits for comparisons';
  if(!count(a.selected)||a.selected>a.days-3||![a.forward,a.p05,a.drawdown95].every(money)||
     (!a.selected&&a.forward!==0)||a.drawdown95<0)return incomplete;
  if(!detail)return basics+' · exploratory only';
  return basics+'\nAfter 3 prior days profitable in aggregate at double costs · '+a.selected+'/'+(a.days-3)+
    ' next days selected'+(a.selected?' · net '+usd(a.forward):'')+
    '\n500 resamples at double costs · 5th percentile net '+usd(a.p05)+
    ' · 95th percentile drawdown '+usd(a.drawdown95)+' · exploratory only';
}
function renewal(s){
  if(typeof s?.autoRenew!=='boolean')return '';
  if(s.observationOnly!==true&&s.autoRenew&&s.enabled===true&&s.renewal!=='failed'&&
    (count(s.shadow?.missing)&&s.shadow.missing>0||
     Array.isArray(s.parallel?.rows)&&s.parallel.rows.some(r=>count(r?.missing)&&r.missing>0)))
    return s.gapPolicy==='observe'?'Weekly renewal on · unpriced hold · observations only next week if checks pass':
      'Weekly renewal on · unpriced hold blocks next week';
  const label={waiting:'awaiting verification',failed:'safety checks blocked renewal',
    renewed:'renewed',finished:'finished'};
  const state=Object.hasOwn(label,s.renewal)?' · '+label[s.renewal]:'';
  return 'Weekly renewal '+(s.autoRenew?'on':'off')+state+
    (s.observationOnly===true?' · observations only · study entries locked for review':'');
}
function performance(row){
  const p=row?.report, v=row?.shadow;
  if(!Number.isSafeInteger(row?.weekUntil)||row.weekUntil<=0||row.weekUntil>8640000000000000)return '';
  const end=new Date(row.weekUntil).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const lines=[(row.complete?'Paper week':'Paper run')+' ending '+end+' ET'];
  if(!p)lines.push('No scheduled observations');
  else if([p.attempts,p.failures,p.recent,p.stocks,p.aligned,p.crypto].every(count)&&
    p.stocks+p.crypto===p.attempts&&p.failures<=p.attempts&&p.recent<=p.stocks&&p.aligned<=p.crypto){
    lines.push(p.failures+'/'+p.attempts+' failed · stock data recent '+p.recent+'/'+p.stocks+' · crypto aligned '+p.aligned+'/'+p.crypto);
    const sec=sources(row).find(r=>r.id==='filings');
    lines.push(sec?'SEC fresh '+sec.ok+'/'+sec.checks:'SEC coverage unmeasured');
  }else lines.push('Coverage totals unavailable');
  const more=expanded(p);
  if(more)lines.push(more);
  const sim=simulation(row,false);
  if(sim)lines.push(sim.text);
  if(sim&&sim.text!=='Stock simulation unavailable'&&v.exits&&!v.missing&&Number.isSafeInteger(v.netCents)&&Math.abs(v.netCents)<1e9)
    lines.push('Simulated net on closed examples $'+(v.netCents/100).toFixed(2)+' · excludes unpriced holds');
  else lines.push(v?.missing?'Unpriced simulation · total withheld':'No verified closed result');
  if(row.parallel)lines.push(comparison(row));
  return lines.join('\n');
}
async function weeklyBrief(cfg,remote,now=Date.now(),dir=require('node:path').join(require('node:os').homedir(),'hub')){
  const fs=require('node:fs'),path=require('node:path');
  const file=path.join(dir,'paper-week-reported.txt');
  let last=0;
  try{last=Number(fs.readFileSync(file,'utf8'))||0;}catch(e){if(e.code!=='ENOENT')throw e;}
  const reply=await remote(cfg,'status',12000);
  if(!reply.ok)return null;
  const j=JSON.parse(reply.out),s=j.desk?.research;
  if(j.running!==true||j.desk?.mode!=='paper'||!Array.isArray(s?.history))return null;
  const row=s.history.slice(-8).filter(r=>r?.complete===true&&Number.isSafeInteger(r.weekUntil)&&
    r.weekUntil>last&&r.weekUntil<=now&&now-r.weekUntil<7*86400000).sort((a,b)=>b.weekUntil-a.weekUntil)[0];
  if(!row)return null;
  return {text:[performance(row),renewal(s)].filter(Boolean).join('\n'),
    delivered:()=>fs.writeFileSync(file,String(row.weekUntil),{mode:0o600})};
}
// Only scheduled attempts can advance a check. Never infer recovery just
// because the original warning vanished (e.g. after a weekly rollover).
function validation(s){
  const end=s?.weekUntil;
  if(!Number.isSafeInteger(end)||end<1e12||end>1e13)return [];
  const rows=[];
  for(const r of sources(s)){
    const v=s.report?.validation?.[r.id];
    if(!v||!count(v.streak)||v.streak>3||!Number.isSafeInteger(v.at)||
       v.at<end-604800000||v.at>=end||v.streak>r.ok||v.streak&&r.misses||
       r.checks-r.ok<3)continue;
    rows.push({label:r.label,streak:v.streak,at:v.at});
  }
  return rows;
}
// Re-reading a status snapshot cannot increment a counter or initiate a job.
function investigate(d){
  const s=d?.research;
  if(d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||
     s?.enabled!==true||s.cryptoActive!==true||d.stopped!==false)return '';
  const repeated=sources(s).filter(r=>r.misses>=3&&!(r.id==='filings'&&sec(d)==='fresh'));
  const trial={
    filings:'compare SEC refresh times with the next three AAPL checks',
    depth:'compare quote age with receipt delay on the next three checks',
    bars:'compare minute close times with quote times on the next three checks',
    halts:'verify three consecutive halt feed responses before interpreting empty matches',
    comparison:'compare source timestamps before measuring price differences',
    news:'separate empty news searches from failed requests over the next three checks',
    discussion:'compare discussion timeouts with successful empty searches',
    Coinbase:'compare Coinbase availability with simultaneous Bitstamp checks',
    Bitstamp:'compare Bitstamp availability with simultaneous Coinbase checks'
  };
  if(repeated.length){
    const r=repeated.sort((a,b)=>b.misses-a.misses)[0];
    if(validation(s).some(v=>v.label===r.label))
      return 'Research check · '+r.label+' missed '+r.misses+' in a row. Watching for three successful checks in a row. Proposed test · '+trial[r.id]+'.';
    return 'Research check · '+r.label+' missed '+r.misses+' in a row. Proposed test · '+trial[r.id]+'.';
  }
  if(s.active===true){
    const live=require('./desk-evidence').live(s);
    const gaps=live.filter(r=>r.state==='gap'&&r.rechecks!=null&&r.rechecks<3);
    if(gaps.length)return 'After a gap · timely intervals '+gaps.map(r=>r.symbol+' '+r.rechecks+'/3').join(', ')+'. Gap retained.';
    const delayed=require('./desk-evidence').read(d).filter(row=>row.c?.gaps>=2&&
      !live.some(r=>r.symbol===row.symbol&&r.rechecks===3));
    if(delayed.length)return 'Repeated quote gaps · '+delayed.map(r=>r.symbol).join('/')+
      '. Proposed test · compare receipt delays with repeated source times over the next hour.';
  }
  return '';
}
function concerns(d){
  const s=d.research;
  if(!s?.weekUntil||!s.enabled)return [];
  const list=[];
  if(s.selfTest?.passed===false)list.push('synthetic Stop drill failed');
  if(s.observationOnly===true)list.push('study entries locked after an unpriced hold');
  const warning=simulation(s)?.warning;
  if(warning)list.push(warning);
  if(s.parallel){
    if(comparison(s).includes('unavailable'))list.push('parallel results unavailable');
    else if(s.parallel.rows.some(r=>r.missing))list.push('unpriced parallel history');
  }
  if(!s.cryptoActive||d.stopped)return list;
  const evidence=require('./desk-evidence');
  const live=d.mode==='paper'&&d.reader==='webull'&&d.stockSource==='webull'&&d.stopped===false?evidence.live(s):[];
  const stale=[...new Set([...evidence.stale(d),...live.filter(r=>r.state==='stale').map(r=>r.symbol)])];
  if(stale.length)list.push('paper quotes over 150s old on '+stale.join('/'));
  const invalid=live.filter(r=>r.state==='invalid').map(r=>r.symbol);
  if(invalid.length)list.push('invalid session evidence on '+invalid.join('/'));
  if(s.stockOverdue)list.push('stock checks overdue');
  if(s.cryptoOverdue)list.push('crypto checks overdue');
  if(s.overdue&&!s.stockOverdue&&!s.cryptoOverdue)list.push('research overdue');
  const testing=validation(s).filter(v=>v.streak<3);
  const progress=[];
  for(const row of sources(s)){
    // Filing coverage is sampled only on AAPL. The collector can recover
    // before the next AAPL rotation. Retain history without a stale outage.
    if(row.id==='filings'&&sec(d)==='fresh')continue;
    if(row.misses>=3)list.push(row.label+' missed '+row.misses+' in a row');
    else{
      const check=testing.find(v=>v.label===row.label);
      if(check)progress.push(check.label+' '+check.streak+'/3');
    }
  }
  if(progress.length)list.push('rechecking '+progress.join(', '));
  if(['failed','stale'].includes(sec(d)))list.push('SEC '+sec(d));
  return list;
}
function times(s,et){
  const when=n=>Number.isSafeInteger(n)&&n>=s.weekUntil-604800000&&n<s.weekUntil?et(n)+' ET':'';
  const parts=[];
  if(s.enabled&&s.cryptoActive&&when(s.nextCryptoAt))parts.push('Next crypto due '+when(s.nextCryptoAt));
  const c=s.lastCrypto;
  if(c&&when(c.at)&&['BTC-USD','ETH-USD'].includes(c.symbol)){
    const result=['Within 25 bp at capture','Prices diverge','Times stale or misaligned','Incomplete coverage'].includes(c.comparison)?c.comparison:'Unavailable';
    parts.push(c.symbol+' · '+when(c.at)+' · '+result);
  }
  return parts;
}
function trials(data){
  const lines=[];
  for(const key of ['stock','crypto']){
    const group=data?.[key];
    if(!group||typeof group!=='object'||Array.isArray(group))continue;
    const values=['continued','reversed','flat','missing','pending'].map(k=>group[k]??0);
    if(!values.every(count))continue;
    const [up,down,flat,missing,pending]=values;
    lines.push((key==='stock'?'Stock':'Crypto')+' headline trials · '+up+' continued · '+down+' reversed · '+flat+' flat · '+missing+' missing · '+pending+' pending');
  }
  return lines.length?['Last 7 days, including manual checks. One trial per event, shared across publisher labels.',...lines]:[];
}
function summary(d){
  const s=d.research,r=s?.report;
  if(!s?.weekUntil)return '';
  const watch=concerns(d),rows=[];
  if(r&&[r.crypto,r.aligned,r.stocks,r.recent].every(count)&&r.aligned<=r.crypto&&r.recent<=r.stocks){
    rows.push('Crypto aligned '+r.aligned+'/'+r.crypto);
    rows.push(r.stocks?'Recent stock pairs '+r.recent+'/'+r.stocks:'No stock checks yet');
  }
  if(typeof s.selfTest?.passed==='boolean')rows.push('Stop drills '+(s.selfTest.passed?'passed':'failed'));
  if(watch.length)rows.push('Check '+watch.join(', '));
  return rows.join(' · ');
}
async function health(cfg,remote,onMaintenance,onDesk) {
  const reading=(level,value)=>({key:'ts.research',label:'Paper research',level,value});
  try {
    const r=await remote(cfg,'status',12000);
    if(!r.ok)throw Error();
    const j=JSON.parse(r.out),d=j.desk,s=d?.research;
    onDesk?.(j);
    if(j.maintenance)onMaintenance?.(j.maintenance);
    if(j.running!==true||!d)throw Error();
    if(!s?.weekUntil)return reading('info','no scheduled week');
    if(!s.enabled){
      if(['failed','waiting'].includes(s.renewal)&&renewal(s))return reading('warn',renewal(s));
      return reading('info','week ended');
    }
    const watch=concerns(d);
    const test=investigate(d);
    if(watch.length||test)return reading(s.selfTest?.passed===false?'bad':'warn',[watch.join(', '),test].filter(Boolean).join(' · '));
    if(!s.cryptoActive||d.stopped)return reading('info','paused');
    if(!s.report?.attempts)return reading('info','awaiting first observation');
    return reading('ok',summary(d)||'scheduled');
  }catch{return reading('info','status unavailable');}
}
module.exports={costs,diagnostics,investigate,validation,ruleNames,lockLabel,gapReason,studyActivity,stockNames,expanded,performance,renewal,weeklyBrief,simulation,comparison,leaderboard,audit,trials,summary,health,sources,concerns,sec,secReport,times};
