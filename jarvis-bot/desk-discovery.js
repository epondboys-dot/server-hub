'use strict';
// Desk discovery compares stocks and crypto beyond the core watchlist.
// In HQ use desk research. In Brain Home open Trading → Research intelligence
// → Quotes for coverage or Rules for results after costs. Observations
// are separate from positions and the nine paper rules.
const whole=(n,max=100000000)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const inputs=['checking','observing','halt notice','notice unavailable','Stale bars',
  'Missing observations','Missing pattern','Outside session','inputs unavailable'];
const states=['sampling','waiting','observing','measured','missing','wide','stale','notice','unavailable'];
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
    const b=r.books;
    if(b===null)return row;
    if(!states.includes(b?.last)||!valid(b.watch)||!valid(b.latest)||
       !whole(b.measured,500)||!whole(b.missing,500-b.measured)||
       !whole(b.days,Math.min(8,b.measured+b.missing))||!whole(b.distinct,b.measured+b.missing)||
       !whole(b.attempts,r.attempts)||!whole(b.skips,b.attempts)||
       b.measured+b.missing+Number(!!b.watch)>b.attempts-b.skips)return invalid;
    row.books={last:b.last,watch:b.watch,latest:b.latest,measured:b.measured,missing:b.missing,comparison:comparison(b),
      days:b.days,distinct:b.distinct,attempts:b.attempts,skips:b.skips};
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
      (b?' · bid/ask '+b.measured+' pairs / '+b.missing+' gaps'+(b.watch?' · '+b.watch:''):'');
  })];
}
module.exports={read,lines};
