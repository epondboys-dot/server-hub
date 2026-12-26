'use strict';
// Desk discovery compares stocks and crypto beyond the core watchlist.
// In HQ use desk research. In Brain Home open Trading → Research intelligence
// → Quotes for coverage or Rules for results after costs. Observations
// are separate from positions and the nine paper rules.
const whole=(n,max=100000000)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const inputs=['checking','observing','halt notice','notice unavailable','Stale bars',
  'Missing observations','Missing pattern','Outside session','inputs unavailable'];
const states=['sampling','waiting','observing','measured','missing','wide','stale','notice','unavailable'];
const gapReasons=['incomplete bars','late bars','discontinuity','read failed','window expired','unrecorded',
  'missing minute','invalid close','invalid volume'];
// Only forward rows from the newer protocol. Validate complementary paths
// and matched denominators before putting any estimate on the phone.
function variants(b){
  const rows=b.variants;
  if(!Array.isArray(rows)||rows.length!==3)return [];
  const result=[];
  for(const [i,key] of ['protect','rebound','attention'].entries()){
    const v=rows[i];
    if(v?.key!==key||!whole(v.total,b.measured)||!v.total||v.total!==rows[0].total||
      !whole(v.eligible,v.total)||!whole(v.samples,v.eligible)||!whole(v.short,v.samples)||
      !whole(v.wins,v.samples)||!whole(v.drawdown,10000*v.samples)||
      ![v.stress,v.net,v.baseline].every(Number.isSafeInteger)||
      v.stress< -10000*v.samples||v.net>90000*v.samples||v.stress>v.net||v.drawdown< -v.stress||
      v.baseline< -10000*v.eligible||v.baseline>90000*v.eligible||
      (i<2?(v.samples!==v.total||v.baseline!==rows[0].baseline):v.short!==0)||
      (v.eligible===v.total&&v.baseline!==rows[0].baseline)||
      (v.total===b.measured&&v.eligible===v.total&&v.baseline!==b.comparison[1].stress))return [];
    result.push({name:['Extend gains','Extend flat or down','Prior mentions'][i],
      eligible:v.eligible,unknown:v.total-v.eligible,samples:v.samples,short:v.short,wins:v.wins,
      net:v.net,stress:v.stress,drawdown:v.drawdown,delta:v.stress-v.baseline});
  }
  return rows[0].short+rows[1].short===rows[0].total?result:[];
}
function comparison(b){
  const rows=b.comparison;
  if(b.missing||!b.measured||!Array.isArray(rows)||rows.length!==3)return [];
  const clean=[];
  for(const [i,key] of ['five','fifteen','adaptive'].entries()){
    const r=rows[i];
    if(r?.key!==key||!whole(r.samples,b.measured)||i<2&&r.samples!==b.measured||
       !whole(r.wins,r.samples)||!Number.isSafeInteger(r.net)||!Number.isSafeInteger(r.stress)||
       r.net>r.samples*90000||r.stress< -r.samples*10000||r.stress>r.net||
       !whole(r.drawdown,r.samples*10000)||r.drawdown< -r.stress)return [];
    clean.push({name:['5 min','15 min','Prior days or cash'][i],samples:r.samples,
      wins:r.wins,net:r.net,stress:r.stress,drawdown:r.drawdown});
  }
  return clean;
}
function director(b,checked){
  const d=b.director,r=d?.latest;
  const reasons={thin:'too few matches',weak:'weak after costs',unknown:'missing context',gap:'prior quote gap',positive:'positive stress test'};
  if(!r||!['mention','quiet','unknown'].includes(r.category)||!Object.hasOwn(reasons,r.reason)||
    typeof r.reason!=='string'||!['cash','five','fifteen'].includes(r.choice)||
    !whole(r.count,500)||!whole(r.days,Math.min(6,r.count))||!whole(r.names,r.count)||
    typeof d.open!=='boolean'||d.open!==!!b.watch||!whole(d.finished,b.measured+b.missing)||
    (!d.open&&!d.finished)||![d.five,d.fifteen,d.cash].every(v=>whole(v,d.finished))||
    d.five+d.fifteen+d.cash!==d.finished||!whole(d.unknown,d.cash)||
    (!d.open&&!d[r.choice])||(r.reason==='unknown')!==(r.category==='unknown')||
    (r.choice!=='cash')!==(r.reason==='positive'))return;
  const thin=r.days<3||r.names<3||r.count<12;
  if(thin&&['positive','weak'].includes(r.reason)||!thin&&r.reason==='thin')return;
  const result={choice:{cash:'Cash',five:'5 min',fifteen:'15 min'}[r.choice],reason:reasons[r.reason],
    open:d.open,count:r.count,days:r.days,names:r.names,finished:d.finished,cash:d.cash,unknown:d.unknown};
  const s=d.score,n=d.finished-d.cash;
  if(checked&&!b.missing&&d.finished&&s&&[s.total,s.baseline].every(Number.isSafeInteger)&&
    s.total>=-10000*n&&s.total<=90000*n&&whole(s.drawdown,10000*n)&&s.drawdown>=-s.total&&
    s.baseline>=-10000*d.finished&&s.baseline<=90000*d.finished&&
    (d.finished!==b.measured||s.baseline===b.comparison[2].stress))
    result.score={total:s.total,delta:s.total-s.baseline,drawdown:s.drawdown};
  return result;
}
function read(j,now=Date.now()){
  const d=j?.desk,data=d?.discovery;
  if(j?.running!==true||d?.mode!=='paper'||d.reader!=='webull'||d.stockSource!=='webull'||!data)return [];
  const disabled=j.hardOff!==false||d.stopped!==false||d.research?.enabled!==true||
    d.research?.cryptoActive!==true||data.allowed!==true;
  return ['stocks','crypto'].map(kind=>{
    const stock=kind==='stocks',label=stock?'Stocks':'Crypto',r=data[kind];
    const invalid={label,state:'unavailable'};
    if(data.version!==1||!r||typeof data.allowed!=='boolean')return invalid;
    if(r.state==='waiting')return {label,state:disabled?'paused':'waiting'};
    const valid=s=>s===null||typeof s==='string'&&(stock?/^[A-Z]{1,5}$/:/^[A-Z0-9]{2,12}-USD$/).test(s);
    if(!['old','recent'].includes(r.state)||!whole(r.at,now)||r.at===0||
       !whole(r.screened,100000)||!whole(r.qualified,r.screened)||!whole(r.queue,Math.min(72,r.qualified))||!r.queue||
       !whole(r.measured,500)||!whole(r.missing,500-r.measured)||!whole(r.pending,12)||
       !whole(r.attempts)||!whole(r.skips,r.attempts)||r.measured+r.missing+r.pending>r.attempts-r.skips||
       !valid(r.latest)||!(r.input===null||inputs.includes(r.input))||
       !(r.checked===null&&r.latest===null||whole(r.checked,now)&&r.checked>0&&r.latest))return invalid;
    const scanAge=Math.floor((now-r.at)/60000);
    const age=r.checked?Math.floor((now-r.checked)/60000):null;
    const state=disabled?'paused':r.state==='old'||scanAge>(stock?362:32)?'old scan':
      stock&&d.research.active!==true?'between sessions':
      (age??scanAge)>(stock?12:15)?'check sampling':'recent scan';
    const {screened,qualified,queue,measured,missing,pending,latest,input,attempts,skips}=r;
    const row={label,state,scanAge,age,screened,qualified,queue,measured,missing,pending,latest,input,attempts,skips};
    if(whole(r.retrying,pending))row.retrying=r.retrying;
    if(whole(r.recovered,measured))row.recovered=r.recovered;
    if(missing&&r.gapCounts&&typeof r.gapCounts==='object'&&!Array.isArray(r.gapCounts)){
      const pairs=Object.entries(r.gapCounts);
      if(pairs.every(([k,n])=>gapReasons.includes(k)&&whole(n,missing)&&n>0)&&
         pairs.reduce((sum,[,n])=>sum+n,0)===missing)
        row.causes=pairs.map(([k,n])=>k+' ×'+n).join(', ');
    }
    if(missing&&r.gap?.symbol&&valid(r.gap.symbol)&&gapReasons.includes(r.gap.reason))
      row.gap={symbol:r.gap.symbol,reason:r.gap.reason};
    const b=r.books;
    if(b===null)return row;
    if(!states.includes(b?.last)||!valid(b.watch)||!valid(b.latest)||
       !whole(b.measured,500)||!whole(b.missing,500-b.measured)||
       !whole(b.days,Math.min(8,b.measured+b.missing))||!whole(b.distinct,b.measured+b.missing)||
       !whole(b.attempts,r.attempts)||!whole(b.skips,b.attempts)||
       b.measured+b.missing+Number(!!b.watch)>b.attempts-b.skips)return invalid;
    row.books={last:b.last,watch:b.watch,latest:b.latest,measured:b.measured,missing:b.missing,comparison:comparison(b),
      days:b.days,distinct:b.distinct,attempts:b.attempts,skips:b.skips};
    if(row.books.comparison.length)row.books.variants=variants(b);
    const decision=director(b,row.books.comparison.length);
    if(decision)row.books.director=decision;
    return row;
  });
}
function lines(j){
  const rows=read(j);
  if(!rows.length)return [];
  return ['Discovery · observations only',...rows.map(r=>{
    if(!r.queue)return r.label+' · '+r.state;
    const b=r.books;
    return r.label+' · '+r.state+' · '+r.queue+' rotating'+(r.latest?' · '+r.latest+' '+r.age+'m ago':'')+
      ' · bars '+r.measured+' done / '+r.pending+' pending / '+r.missing+' gaps'+
      (r.gap?' ('+r.gap.symbol+' '+r.gap.reason+')':'')+(r.retrying?' · '+r.retrying+' rechecking':'')+
      (b?' · bid/ask '+b.measured+' pairs / '+b.missing+' gaps'+(b.watch?' · '+b.watch:' · '+b.last):'')+
      (b?.director?' · last study '+b.director.choice+' ('+b.director.reason+')':'');
  })];
}
module.exports={read,lines};
