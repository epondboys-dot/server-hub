'use strict';
// Paper research health comes from the existing read-only desk status reply.
// Count provider responses separately from searches that found stories.
const labels={news:'News',discussion:'Discussion',Coinbase:'Coinbase',Bitstamp:'Bitstamp',
  comparison:'Aligned pairs',depth:'Recent Webull depth',bars:'Recent minute bars',halts:'Nasdaq halts',filings:'Fresh SEC checks'};
function count(n){return Number.isSafeInteger(n)&&n>=0&&n<=1500;}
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
function concerns(d){
  const s=d.research;
  if(!s?.weekUntil||!s.enabled)return [];
  const list=[];
  if(s.selfTest?.passed===false)list.push('synthetic Stop drill failed');
  if(!s.cryptoActive||d.stopped)return list;
  if(s.stockOverdue)list.push('stock checks overdue');
  if(s.cryptoOverdue)list.push('crypto checks overdue');
  if(s.overdue&&!s.stockOverdue&&!s.cryptoOverdue)list.push('research overdue');
  for(const row of sources(s)){
    if(row.misses>=3)list.push(row.label+' missed '+row.misses+' in a row');
  }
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
async function health(cfg,remote) {
  const reading=(level,value)=>({key:'ts.research',label:'Paper research',level,value});
  try {
    const r=await remote(cfg,'status',12000);
    if(!r.ok)throw Error();
    const j=JSON.parse(r.out),d=j.desk,s=d?.research;
    if(j.running!==true||!d)throw Error();
    if(!s?.weekUntil)return reading('info','no scheduled week');
    if(!s.enabled)return reading('info','week ended');
    const watch=concerns(d);
    if(watch.length)return reading(s.selfTest?.passed===false?'bad':'warn',watch.join(', '));
    if(!s.cryptoActive||d.stopped)return reading('info','paused');
    if(!s.report?.attempts)return reading('info','awaiting first observation');
    return reading('ok',summary(d)||'scheduled');
  }catch{return reading('info','status unavailable');}
}
module.exports={trials,summary,health,sources,concerns,sec,times};
