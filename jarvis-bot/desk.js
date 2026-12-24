// Jarvis: Trading Desk controls (owner decisions 12 and 13).
//   desk status, desk research, desk report, desk link   read-only (report: each open trade with P&L, orders, recent fills)
//   pause desk / resume desk           paper entries off / on (no confirmation)
//   stop desk, restart desk, start desk   ask first. Use confirm stop desk, confirm restart desk or confirm start desk within 5 minutes.
// The SSH key can only run these on tradingserver (forced command there), so even a bug here cannot clear
// hard-off, reset, change limits or keys, or touch real money.
'use strict';
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const KEY = path.join(os.homedir(), '.ssh', 'jarvis_desk_ed25519');
const researchWatch = require('./desk-research');
const WINDOW_MS = 5 * 60 * 1000;
const CONFIRM = {
  stop: 'Full **Stop**: the desk tries to close every virtual position at current prices, then freezes fills. It keeps running; you reset it on the desk page.',
  restart: '**Restart** the desk program. Saved paper entries and pending orders may resume. Verify desk status afterward.',
  start: '**Start** the desk service. It resumes its saved state. Refused while hard-off is latched.',
};
let pending = null, generation=0;
function preview(action,by,channel,at=Date.now()) {
  if (!by || !channel || !['stop','start','restart','update'].includes(action)) throw Error('Missing desk approval context');
  generation++;
  pending={action,by,channel,at};
}
function consume(action,by,channel,now=Date.now()) {
  if (!pending || pending.by!==by || pending.channel!==channel || pending.action!==action) return false;
  const age=now-pending.at;
  pending=null;
  return age>=0 && age<WINDOW_MS;
}

function remote(cfg, command, timeoutMs) {
  return transport(cfg,require('./security-station').allow('deskRead',command),timeoutMs);
}
function transport(cfg, command, timeoutMs) {
  const host = cfg.DESK_SSH_HOST || '100.111.197.47';
  return new Promise(resolve => execFile('/usr/bin/ssh',
    ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'ConnectTimeout=10', `epondboys@${host}`, command],
    { timeout: timeoutMs, maxBuffer: 1 << 20 },
    (error, stdout, stderr) => resolve({ ok: !error, out: String(stdout || '').trim(), err: String(stderr || '').trim() })));
}

const money = v => v === null || v === undefined ? '?' : `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = v => v === null || v === undefined ? '?' : `${v >= 0 ? '+' : '−'}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const et = iso => iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const versionLabel = v => typeof v==='string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v) ? 'v'+v : 'version unknown';
const modeLabel = v => ['paper','research'].includes(v) ? v : 'unverified';
const entriesLabel = v => v===true ? 'entries **on**' : v===false ? 'entries off' : 'entries unknown';
function formatReport(j) {
  if(typeof j.running!=='boolean')throw Error('Invalid desk report');
  if (!j.running) {
    const saved = Array.isArray(j.savedPositions) ? j.savedPositions : null;
    return `Desk **not running**${j.hardOff ? ' · **hard-off latched**' : ''}${j.savedStop ? ' · Stop saved' : ''}.\n` +
      (!saved ? 'Saved positions unknown.' : saved.length ? `Saved open positions (prices unknown while it is down): ${saved.map(p => p.symbol).join(', ')}` : 'No open positions saved.');
  }
  if(![j.positions,j.pendingOrders,j.recentFills].every(Array.isArray))throw Error('Incomplete desk report');
  const head = [versionLabel(j.version), modeLabel(j.mode)+' mode', j.stopped===true ? '**Stopped**' : j.stopped===false ? null : 'Stop unknown', entriesLabel(j.entriesEnabled), j.lossLatched ? '**daily loss limit hit**' : null, j.hardOff ? '**hard-off**' : null].filter(Boolean).join(' · ');
  const lines = [`${head}`, `Equity ${money(j.equity)} · today ${signed(j.todayPnl)} · cash ${money(j.cash)} · realized to date ${signed(j.realizedTotal)}`];
  if(j.entriesEnabled===false)
    lines.push(j.entriesArmed===true?'Warning · saved entries still armed. Verify the pause before maintenance.':
      j.entriesArmed===false&&j.accountVerified===true?'Saved paper entries off.':'Saved pause unverified.');
  lines.push(j.positions.length ? `**Open trades (${j.positions.length})**` :
    j.accountVerified===true?'**No open trades.**':'Account snapshot incomplete · open trades unverified.');
  if(j.accountVerified===true&&Number.isSafeInteger(j.pendingOrderCount)&&j.pendingOrderCount>=j.pendingOrders.length)
    lines.push('Pending orders · '+j.pendingOrderCount+(j.pendingOrderCount>j.pendingOrders.length?' · some outside recent order details':''));
  else lines.push('Full pending order count unverified.');
  for (const p of j.positions) lines.push(`- **${p.symbol}** ${p.quantity ?? ''} · cost ${money(p.cost)} → ${money(p.value)} (${signed(p.unrealized)}${p.unrealizedPct !== null ? `, ${p.unrealizedPct >= 0 ? '+' : ''}${p.unrealizedPct}%` : ''})${p.stop !== null ? ` · stop ${money(p.stop)}` : ''}${p.openedAt ? ` · opened ${et(p.openedAt)}` : ''}${p.priceMissing ? ` · no current price (${p.priceMissing})` : ''}`);
  if (j.pendingOrders.length) lines.push(`Pending: ${j.pendingOrders.map(o => `${o.side} ${o.symbol} ${o.quantity ?? ''}`).join(', ')}`);
  if (j.recentFills.length) lines.push(`Recent fills: ${j.recentFills.slice(0, 3).map(f => `${f.side} ${f.symbol} @ ${money(f.price)}${f.realized !== null ? ` (${signed(f.realized)})` : ''} ${et(f.at)}`).join(' · ')}`);
  if (j.valuationMissing) lines.push('Some prices are missing, so equity and P&L may be blank.');
  lines.push(j.mode==='paper'?'Paper only (virtual money). Read-only report.':'Paper mode unverified. Check the desk locally.');
  return lines.join('\n');
}

// Live desk snapshot as text (for `desk report`, plain questions and for agents working on the trading project).
async function liveReport(cfg) {
  const r = await remote(cfg, 'report', 30000);
  try {
    const t = r.out; const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    if (r.ok && j.report===true) return { ok: true, text: formatReport(j) };
  } catch {}
  // Older forced-command script on tradingserver (no `report` yet): fall back to the summary.
  const s = await remote(cfg, 'status', 30000);
  return { ok: s.ok, text: `${s.ok?summarize(s.out):'The desk machine did not answer.'}\nOrder details unavailable.${/REFUSED/.test(r.out) ? '\n(Per-trade detail needs the updated desk key script on tradingserver: rerun `desk-remote/setup-desk-remote.sh` there once.)' : ''}` };
}
const PHONE_URL = 'https://tradingserver.tail7f64e5.ts.net';

function weekSummary(s) {
  if (!Number.isSafeInteger(s?.weekUntil) || s.weekUntil<1 || s.weekUntil>8640000000000000) return '';
  const date=n=>new Date(n).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const state=s.enabled===false?'ended':s.enabled!==true||typeof s.cryptoActive!=='boolean'?'unverified':
    !s.cryptoActive?'paused':s.overdue?'overdue':'scheduled';
  const last=Math.max(...[s.last?.at,s.lastCrypto?.at].filter(v=>Number.isSafeInteger(v)&&v>=s.weekUntil-604800000&&v<=s.weekUntil));
  const renewal=researchWatch.renewal(s);
  return 'Paper research week '+state+' · end '+date(s.weekUntil)+(last>0?' · last attempt '+date(last):' · awaiting first check')+(renewal?' · '+renewal:'');
}
function activityText(a){
  return a?'Simulations · '+a.holds+' holding · '+a.signals+' pending'+(a.busy?' · research busy':''):
    'Simulation activity unverified';
}
async function checkIdle(cfg,read=remote,{paused=false}={}){
  const unknown={idle:null,reason:'Desk restart withheld. Check desk status, desk report and desk research before retrying.'};
  const before=generation;
  try{
    const load=async cmd=>{
      const r=await read(cfg,cmd,15000);
      if(!r.ok)throw Error();
      return JSON.parse(r.out);
    };
    const account=await load('report');
    if(paused&&account.entriesEnabled===true)
      return {idle:false,reason:'Paper entries are enabled.'};
    if(account.positions?.length||account.pendingOrders?.length||account.pendingOrderCount>0)
      return {idle:false,reason:'Desk restart withheld. Open position or pending order reported.'};
    if(account.entriesEnabled===false&&account.entriesArmed===true)
      return {idle:false,reason:'Desk restart withheld. Saved entries remain armed.'};
    if(account.accountVerified!==true||account.pendingOrderCount!==0)
      return {idle:null,reason:'Desk restart withheld. Verify full order count and account checks on Desk 0.4.190 or later.'};
    if(account.report!==true||account.mode!=='paper'||account.stopped!==false||
       paused&&(account.entriesEnabled!==false||account.entriesArmed!==false)||
       account.valuationMissing!==false||account.lossLatched!==false||
       ![account.positions,account.pendingOrders].every(a=>Array.isArray(a)&&a.length===0))return unknown;
    const status=await load('status'), d=status.desk;
    if(before!==generation||![account,status].every(x=>x.running===true&&x.hardOff===false&&x.savedStop===false)||
       status.mode!=='paper'||d?.mode!=='paper'||d.stopped!==false||d.openVirtualPositions!==0||d.pendingOrderCount!==0||
       d.version!==account.version||versionLabel(d.version)==='version unknown'||
       typeof d.entriesEnabled!=='boolean'||d.entriesEnabled!==account.entriesEnabled)return unknown;
    // On 0.4.190 the app updater may bootstrap the new diagnostic fields.
    // Maintenance needs both saved readings even on legacy installations.
    const legacy=account.version==='0.4.190'&&!paused&&account.entriesArmed===undefined&&
      d.entriesArmed===undefined&&d.lossLatched===undefined;
    if(!legacy&&(account.entriesArmed!==d.entriesEnabled||d.entriesArmed!==account.entriesArmed||d.lossLatched!==false))
      return unknown;
    const a=researchWatch.studyActivity(d.research);
    if(!a||a.holds||a.signals||a.busy)return {idle:a?false:null,reason:activityText(a)+'. Wait for idle studies, then request a new preview.'};
    return {idle:true,reason:null};
  }catch{return unknown;}
}
async function restartBlocker(cfg,read=remote){
  return (await checkIdle(cfg,read)).reason;
}
function summarize(text) {
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (j.running===false) return `desk **not running**${j.hardOff ? ' · **hard-off latched**' : ''} · saved mode ${modeLabel(j.mode)}${j.savedStop ? ' · Stop saved' : ''}`;
    if (j.running===true && j.desk) {
      const d=j.desk;
      const state=j.hardOff===true?'**hard-off latched**':d.stopped===true?'**Stopped**':
        j.hardOff===false&&d.stopped===false?'active':'Stop or hard-off unverified';
      const count=Number.isSafeInteger(d.openVirtualPositions)&&d.openVirtualPositions>=0?d.openVirtualPositions:'?';
      return [`desk running (${versionLabel(d.version)})`, 'mode '+modeLabel(d.mode),state,
        entriesLabel(d.entriesEnabled),count+' open position(s)',
        (Number.isSafeInteger(d.pendingOrderCount)&&d.pendingOrderCount>=0?d.pendingOrderCount:'?')+' pending order(s)'].join(' · ')+[activityText(researchWatch.studyActivity(d.research)),weekSummary(d.research),researchWatch.summary(d)].filter(Boolean).map(line=>'\n'+line).join('');
    }
  } catch {}
  return 'No verified desk response. Check desk status before retrying.';
}

const RX = /^(desk research|desk report|desk link|desk page|desk status|pause desk|resume desk|stop desk|restart desk|start desk|confirm (stop|restart|start) desk|cancel(?: desk)?)$/i;
const isDeskCommand = t => RX.test(t.trim());

async function run(cfg, action, reply, timeoutMs = 60000) {
  const r = await transport(cfg,require('./security-station').allow('deskControl',action),timeoutMs);
  let message;
  if(r.ok){
    if(action==='start'||action==='restart')message=summarize(r.out);
    else try{
      const j=JSON.parse(r.out);
      if(action==='pause'&&j.paused===true&&j.entriesEnabled===false)
        message='Paper entries are **off**. Check desk report for positions and pending orders.';
      if(action==='resume'&&j.resumed===true&&typeof j.entriesEnabled==='boolean')
        message=j.entriesEnabled?'Paper entries are **on**.':'Asked to resume, but entries are still off. Check the desk page.';
      if(action==='stop'&&j.stopped===true)
        message='Desk **Stopped**'+(j.saved===true?' (saved)':'')+'. Check desk report to verify positions.';
    }catch{}
  }
  return reply(message?'**Trading Desk:** '+message:'**Unverified.** Check desk status before retrying.');
}

async function handle(text, author, cfg, reply, channel) {
  const cmd = text.trim().toLowerCase();
  if (cmd === 'desk research') {
    let text;
    try {text=await brainRead(cfg,'research');}catch{text='Research status unavailable. Try again shortly.';}
    return reply(require('./desk-evidence').compact(text));
  }
  if (cmd === 'desk status') {
    let status;
    try {status=await brainRead(cfg,'status');}catch{status='Desk status unavailable. Verify on tradingserver.';}
    if(status.length>1850)status=status.slice(0,1800).split('\n').slice(0,-1).join('\n')+'\nSee Trading → Desk status for the full leaderboard.';
    return reply('**Trading Desk:** '+status);
  }
  if (cmd === 'desk report') { const r = await liveReport(cfg); return reply(`**Trading Desk**\n${r.text}`); }
  if (cmd === 'desk link' || cmd === 'desk page') return reply(`Phone desk page (Tailscale on, paired device): ${PHONE_URL}\nIt shows status and the market map and has Stop and hard-off. Full controls stay on the desk page at tradingserver.`);
  if (cmd === 'pause desk' || cmd === 'resume desk') {pending=null;generation++;}
  if (cmd === 'pause desk') return run(cfg, 'pause', reply);
  if (cmd === 'resume desk') return run(cfg, 'resume', reply);
  const ask = /^(stop|restart|start) desk$/.exec(cmd);
  if (ask) {
    preview(ask[1],author,channel);
    const target=ask[1]+' desk';
    return reply(`${CONFIRM[ask[1]]}\nType \`confirm ${target}\` within 5 minutes, or \`cancel desk\`.`);
  }
  if (cmd === 'cancel' || cmd === 'cancel desk') { if (pending && (pending.by!==author || pending.channel!==channel)) return reply('Nothing to cancel here.');
    const had = pending; pending = null; generation++; return reply(had ? `${had.action} cancelled.` : 'Nothing to cancel.'); }
  const confirm = /^confirm (restart|stop|start) desk$/.exec(cmd);
  if (confirm) {
    const action=confirm[1];
    if (!consume(action,author,channel)) return reply(`Nothing to confirm. Type \`${action} desk\` first.`);
    if(action==='restart'){
      const reason=await restartBlocker(cfg);
      if(reason)return reply(reason);
    }else await reply(`Working on it: ${action} desk…`);
    return run(cfg, action, reply, 180000);
  }
  return null;
}

// Only fixed read operations. Never relay raw command or SSH errors to the browser.
async function brainRead(cfg,kind,runRead=remote,includePanel=false){
  if(!['status','report','research'].includes(kind))throw Error('Unknown desk view');
  const r=await runRead(cfg,kind==='report'?'report':'status',30000);
  if(!r.ok)throw Error('Desk unavailable');
  const j=JSON.parse(r.out);
  if(typeof j.running!=='boolean'||(kind==='report'&&j.report!==true))throw Error('Invalid desk reply');
  if(kind==='report')return formatReport(j);
  if(!j.running)return summarize(r.out);
  if(!j.desk)throw Error('Desk unavailable');
  const d=j.desk,s=d.research;
  const status=['Pending paper read','Stale paper read','Read failed or invalidated','Sandbox account list only','Paper snapshot received','Not configured'].includes(d.readerStatus)?d.readerStatus:'unverified';
  const provider=['webull','alpaca'].includes(d.reader)?d.reader:'';
  const account=provider==='webull'&&status==='Stale paper read'?
    'Webull account check is over a minute old. Feed freshness is measured separately.':
    provider ? 'Paper reader · '+provider+' · '+status : 'Reader verification needs the latest desk update.';
  const reader=provider==='webull'?account+' · Sandbox only. Production API approval is not checked.':account;
  const paused=d.stopped===true||j.hardOff===true||Boolean(s?.weekUntil&&s.cryptoActive===false);
  const active=s?.enabled===true&&s.active===true&&!paused;
  const checks=s?.enabled===false?'Scheduled research off':
    s?.enabled!==true||typeof s.active!=='boolean'?'Stock checks unverified':
    paused?'Stock checks paused':active?'Stock checks active':'Stock checks waiting for market hours';
  const pulse=require('./desk-evidence').pulseLine(j);
  const discovery=require('./desk-discovery').lines(j);
  const observations=require('./research-panel').observationLine(j);
  if(kind==='status')return [summarize(r.out),reader,s&&checks,pulse,researchWatch.simulation(s)?.text,
    observations,...discovery,researchWatch.audit(s),researchWatch.leaderboard(s)].filter(Boolean).join('\n');
  if(!s)return 'Research schedule requires the next desk update.\n'+reader;
  const lines=[reader,checks+(s.enabled===true?' · next '+(researchWatch.stockNames.includes(s.next)?s.next:'unknown'):''),
    'Scheduled Nasdaq halt checks '+(s.halts===true?'on':s.halts===false?'off':'unknown')];
  if(provider==='webull')lines.push('Paper '+entriesLabel(d.entriesEnabled));
  if(pulse)lines.push(pulse);
  const audit=researchWatch.audit(s,true);
  if(audit&&!s.parallel)lines.push(audit);
  if(active&&Array.isArray(s.feeds)){
    const feeds=s.feeds.slice(0,researchWatch.stockNames.length);
    const older=researchWatch.stockNames.filter(name=>feeds.some(f=>f?.symbol===name&&f.evidence?.overdue===true));
    if(older.length)lines.push('Last sample over 20 min ago · '+older.join(', '));
  }
  if(d.reader==='webull')lines.push(d.stockSource==='webull'?
    'Webull sandbox · local simulations require fresh timestamped books.':'Webull paper reader · stock simulation source unverified.');
  const week=weekSummary(s);
  if(week){
    const pastMisses=researchWatch.sec(d)==='fresh'&&researchWatch.sources(s).find(r=>r.id==='filings')?.misses;
    lines.push(week,...researchWatch.times(s,et),'SEC filings · '+researchWatch.secReport(d,et)+
      (pastMisses>=3?' · last '+pastMisses+' AAPL samples missed fresh filings, awaiting next sample':''));
    if(s.coreSeconds===180&&s.enabled===true)lines.push('Core stock checks scheduled every 3 min during market hours');
    const sim=researchWatch.simulation(s);
    if(sim)lines.push(sim.text);
    const alerts=researchWatch.concerns(d);
    if(alerts.length)lines.push('Needs attention · '+alerts.join(', '));
    if(observations)lines.push(observations);
    lines.push(...discovery);
    const evidence=require('./desk-evidence');
    const experiment=!paused&&researchWatch.investigate(d);
    if(experiment)lines.push(experiment);
    const progress=researchWatch.validation(s);
    if(progress.length)lines.push('Source rechecks · consecutive successes · '+progress.map(x=>x.label+' '+x.streak+'/3').join(', '));
    lines.push(...evidence.research(d,!paused));
    if(s.parallel){
      const comparison=researchWatch.comparison(s);
      const size=!comparison.includes('unavailable')&&evidence.sizing(d);
      if(size)lines.push(size);
      lines.push(comparison);
    }
    if(s.parallel&&audit)lines.push(audit);
    lines.push(...researchWatch.diagnostics(s));
    const coverage=researchWatch.sources(s);
    if(coverage.length)lines.push('Source checks since monitoring began · '+coverage.map(x=>x.label+' '+x.ok+'/'+x.checks).join(' · '));
    const count=k=>Number.isSafeInteger(s.report?.[k])&&s.report[k]>=0&&s.report[k]<=1500?s.report[k]:'?';
    lines.push('Core · Stock checks '+count('stocks')+' · recent depth and bars '+count('recent')+' · delayed '+count('delayed')+' · halt checks '+count('haltChecks'),
      'Crypto comparisons '+count('crypto')+' · aligned '+count('aligned')+' · news '+count('news')+' · discussion '+count('discussion')+' · failed attempts '+count('failures'),
      'Stop drills '+(s.selfTest?.passed===true?'passed':s.selfTest?.passed===false?'failed':'pending')+' · coverage only, no profitability claim');
    const more=researchWatch.expanded(s.report);
    if(more)lines.push(more);
    if(s.report?.sources?.bars)lines.push('Fresh regime labels '+count('classified')+' · halt matches '+count('haltMatches')+' · checks with access denied '+count('denied'));
  }
  if(!week)lines.push(...discovery);
  lines.push(...researchWatch.trials(d.trials));
  if(typeof s.previous?.complete==='boolean')lines.push(researchWatch.performance(s.previous));
  else if(s.previous?.report){
    const p=s.previous.report;
    if([p.attempts,p.failures,p.aligned,p.crypto,p.recent,p.stocks].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1500))
      lines.push('Previous run · '+p.attempts+' attempts · '+p.failures+' failed · '+p.aligned+'/'+p.crypto+' aligned crypto · '+p.recent+'/'+p.stocks+' recent stock pairs');
  }
  if(Array.isArray(s.sessions)){
    const days=s.sessions.slice(-7).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x?.date)&&
      [x.attempts,x.bothRecent,x.failed,x.gaps].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=390)&&
      x.attempts>0&&x.bothRecent+x.failed<=x.attempts&&x.gaps<x.attempts);
    if(days.length){
      lines.push('Scheduled checks · depth and bars both recent / attempts · observed intervals only');
      for(const day of days.slice().reverse())lines.push(day.date+' · '+day.bothRecent+'/'+day.attempts+
        ' · '+day.failed+' failed · '+day.gaps+' gaps over 10 min');
    }else lines.push('No scheduled stock observations yet.');
  }
  if(Array.isArray(s.feeds)){
    const seen=new Set();
    for(const entry of s.feeds.slice(0,researchWatch.stockNames.length)){
      if(!researchWatch.stockNames.includes(entry?.symbol)||seen.has(entry.symbol))continue;
      seen.add(entry.symbol);
      const f=entry.evidence;
      if(!f){lines.push(entry.symbol+' · no paper timing checks yet');continue;}
      const label=v=>['recent','delayed','missing','unknown','future','denied'].includes(v)?v:'unknown';
      if(![f.depthRecent,f.barsRecent,f.checks].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=500))continue;
      lines.push(entry.symbol+' · '+et(f.lastAt)+' ET'+(active&&f.overdue===true?' · over 20 min ago':'')+
        ' · depth '+label(f.depth)+' '+f.depthRecent+'/'+f.checks+' · bars '+label(f.bars)+' '+f.barsRecent+'/'+f.checks+
        (f.halt==='match'?' · halt notice':f.halt==='unavailable'?' · halt feed missing':''));
    }
    lines.push('Recent = dated within 2 min at collection. Sandbox only. Live access unverified.');
  }
  if(researchWatch.stockNames.includes(s.last?.symbol)&&Number.isSafeInteger(s.last.at)){
    const x=s.last;
    const reason=['Check failed','Research only, no headline trial','No new trial','Insufficient regular session remaining','Check Nasdaq notices first',
      'Halt check unavailable','Overlapping trial skipped','Missing recent local market observation','Tracking the next 15 minutes'].includes(x.reason)?' · '+x.reason:'';
    lines.push('Last stock check · '+x.symbol+' · '+et(x.at)+' ET'+reason);
    if(typeof x.news==='boolean')lines.push('News '+(x.news?'available':'unavailable')+' · discussion '+(x.discussion?'available':'unavailable')+' · Nasdaq halt matches '+(Number.isSafeInteger(x.halts)&&x.halts>=0?x.halts:x.halts==='off'?'off':'unknown'));
  }
  const text=lines.join('\n');
  return includePanel?{text,panel:require('./research-panel').snapshot(j)}:text;
}
const USAGE = '**Trading Desk**\n- `desk report`: each open trade with P&L, pending orders, recent fills · `desk link`: phone page\n- `desk status` · `desk research` for source coverage, timing and Stop drills\n- `pause desk` / `resume desk`: paper entries off / on\n- `stop desk`, `restart desk`, `start desk`: each asks you to confirm first. Only the latest desk request can be confirmed. Use `cancel desk` to discard it, including an update preview';

module.exports = { preview, consume, brainRead, handle, isDeskCommand, USAGE, liveReport, PHONE_URL, remote, checkIdle, restartBlocker };
