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
let pending = null;
function preview(action,by,channel,at=Date.now()) {
  if (!by || !channel || !['stop','start','restart','update'].includes(action)) throw Error('Missing desk approval context');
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
function formatReport(j) {
  if (!j.running) {
    const saved = Array.isArray(j.savedPositions) ? j.savedPositions : [];
    return `Desk **not running**${j.hardOff ? ' · **hard-off latched**' : ''}${j.savedStop ? ' · Stop saved' : ''}.\n` +
      (saved.length ? `Saved open positions (prices unknown while it is down): ${saved.map(p => p.symbol).join(', ')}` : 'No open positions saved.');
  }
  const head = [`v${j.version}`, `${j.mode} mode`, j.stopped ? '**Stopped**' : null, j.entriesEnabled ? 'entries **on**' : 'entries off', j.lossLatched ? '**daily loss limit hit**' : null, j.hardOff ? '**hard-off**' : null].filter(Boolean).join(' · ');
  const lines = [`${head}`, `Equity ${money(j.equity)} · today ${signed(j.todayPnl)} · cash ${money(j.cash)} · realized to date ${signed(j.realizedTotal)}`];
  lines.push(j.positions.length ? `**Open trades (${j.positions.length})**` : '**No open trades.**');
  for (const p of j.positions) lines.push(`- **${p.symbol}** ${p.quantity ?? ''} · cost ${money(p.cost)} → ${money(p.value)} (${signed(p.unrealized)}${p.unrealizedPct !== null ? `, ${p.unrealizedPct >= 0 ? '+' : ''}${p.unrealizedPct}%` : ''})${p.stop !== null ? ` · stop ${money(p.stop)}` : ''}${p.openedAt ? ` · opened ${et(p.openedAt)}` : ''}${p.priceMissing ? ` · no current price (${p.priceMissing})` : ''}`);
  if (j.pendingOrders.length) lines.push(`Pending: ${j.pendingOrders.map(o => `${o.side} ${o.symbol} ${o.quantity ?? ''}`).join(', ')}`);
  if (j.recentFills.length) lines.push(`Recent fills: ${j.recentFills.slice(0, 3).map(f => `${f.side} ${f.symbol} @ ${money(f.price)}${f.realized !== null ? ` (${signed(f.realized)})` : ''} ${et(f.at)}`).join(' · ')}`);
  if (j.valuationMissing) lines.push('Some prices are missing, so equity and P&L may be blank.');
  lines.push('Paper only (virtual money). Read-only report; nothing was changed.');
  return lines.join('\n');
}

// Live desk snapshot as text (for `desk report`, plain questions and for agents working on the trading project).
async function liveReport(cfg) {
  const r = await remote(cfg, 'report', 30000);
  try {
    const t = r.out; const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    if (j.report) return { ok: true, text: formatReport(j) };
  } catch {}
  // Older forced-command script on tradingserver (no `report` yet): fall back to the summary.
  const s = await remote(cfg, 'status', 30000);
  return { ok: s.ok, text: `${summarize(s.out || s.err) || 'The desk machine did not answer.'}${/REFUSED/.test(r.out) ? '\n(Per-trade detail needs the updated desk key script on tradingserver: rerun `desk-remote/setup-desk-remote.sh` there once.)' : ''}` };
}
const PHONE_URL = 'https://tradingserver.tail7f64e5.ts.net';

function weekSummary(s) {
  if (!Number.isSafeInteger(s?.weekUntil) || s.weekUntil<1 || s.weekUntil>8640000000000000) return '';
  const date=n=>new Date(n).toISOString().slice(0,16).replace('T',' ')+' UTC';
  const state=!s.enabled?'ended':!s.cryptoActive?'paused':s.overdue?'overdue':'scheduled';
  const last=Math.max(...[s.last?.at,s.lastCrypto?.at].filter(v=>Number.isSafeInteger(v)&&v>=s.weekUntil-604800000&&v<=s.weekUntil));
  const renewal=researchWatch.renewal(s);
  return 'Paper research week '+state+' · end '+date(s.weekUntil)+(last>0?' · last attempt '+date(last):' · awaiting first check')+(renewal?' · '+renewal:'');
}
function summarize(text) {
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if ('running' in j) {
      if (!j.running) return `desk **not running**${j.hardOff ? ' · **hard-off latched**' : ''} · saved mode ${j.mode}${j.savedStop ? ' · Stop saved' : ''}`;
      const d = j.desk || {};
      return [`desk running (v${d.version})`, `mode ${d.mode}`, d.stopped ? '**Stopped**' : 'active',
        d.entriesEnabled ? 'entries **on**' : 'entries off', `${d.openVirtualPositions ?? '?'} open position(s)`].join(' · ')+[weekSummary(d.research),researchWatch.summary(d)].filter(Boolean).map(line=>'\n'+line).join('');
    }
    if ('paused' in j) return 'Paper entries are **off**. Pending entries were cancelled; open positions stay.';
    if ('resumed' in j) return j.entriesEnabled ? 'Paper entries are **on**.' : 'Asked to resume, but entries are still off; check the desk page.';
    if ('stopped' in j) return `Desk **Stopped**${j.saved ? ' (saved)' : ''}. ${j.note || ''}`;
  } catch {}
  return 'No verified desk response. Check desk status before retrying.';
}

const RX = /^(desk research|desk report|desk link|desk page|desk status|pause desk|resume desk|stop desk|restart desk|start desk|confirm (stop|restart|start) desk|cancel(?: desk)?)$/i;
const isDeskCommand = t => RX.test(t.trim());

async function run(cfg, action, reply, timeoutMs = 60000) {
  const r = await transport(cfg,require('./security-station').allow(action==='status'?'deskRead':'deskControl',action),timeoutMs);
  const body = summarize(r.out || r.err);
  return reply(r.ok ? `**Trading Desk:** ${body}` : `**Not done.** ${body || 'The desk machine did not answer.'}`);
}

async function handle(text, author, cfg, reply, channel) {
  const cmd = text.trim().toLowerCase();
  if (cmd === 'desk research') {
    let text;
    try {text=await brainRead(cfg,'research');}catch{text='Research status unavailable. Try again shortly.';}
    return reply(text.length>1850?text.slice(0,1800).split('\n').slice(0,-1).join('\n')+'\nSee Trading → Research status for the full report.':text);
  }
  if (cmd === 'desk status') return run(cfg, 'status', reply, 30000);
  if (cmd === 'desk report') { const r = await liveReport(cfg); return reply(`**Trading Desk**\n${r.text}`); }
  if (cmd === 'desk link' || cmd === 'desk page') return reply(`Phone desk page (Tailscale on, paired device): ${PHONE_URL}\nIt shows status and the market map and has Stop and hard-off. Full controls stay on the desk page at tradingserver.`);
  if (cmd === 'pause desk' || cmd === 'resume desk') pending=null;
  if (cmd === 'pause desk') return run(cfg, 'pause', reply);
  if (cmd === 'resume desk') return run(cfg, 'resume', reply);
  const ask = /^(stop|restart|start) desk$/.exec(cmd);
  if (ask) {
    preview(ask[1],author,channel);
    const target=ask[1]+' desk';
    return reply(`${CONFIRM[ask[1]]}\nType \`confirm ${target}\` within 5 minutes, or \`cancel desk\`.`);
  }
  if (cmd === 'cancel' || cmd === 'cancel desk') { if (pending && (pending.by!==author || pending.channel!==channel)) return reply('Nothing to cancel here.');
    const had = pending; pending = null; return reply(had ? `${had.action} cancelled.` : 'Nothing to cancel.'); }
  const confirm = /^confirm (restart|stop|start) desk$/.exec(cmd);
  if (confirm) {
    const action=confirm[1];
    if (!consume(action,author,channel)) return reply(`Nothing to confirm. Type \`${action} desk\` first.`);
    await reply(`Working on it: ${action} desk…`);
    return run(cfg, action, reply, 180000);
  }
  return null;
}

// Only fixed read operations. Never relay raw command or SSH errors to the browser.
async function brainRead(cfg,kind,runRead=remote){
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
  const reader=provider==='webull'&&status==='Stale paper read'?
    'Webull account check is over a minute old. Feed freshness is measured separately.':
    provider ? 'Paper reader · '+provider+' · '+status : 'Reader verification needs the latest desk update.';
  if(kind==='status')return summarize(r.out)+'\n'+reader;
  if(!s)return 'Research schedule requires the next desk update.\n'+reader;
  const lines=[reader,s.enabled ? 'Stock checks '+(s.active?'active':s.weekUntil&&!s.cryptoActive?'paused':'waiting for market hours')+' · next '+(researchWatch.stockNames.includes(s.next)?s.next:'unknown') : 'Scheduled research off',
    'Scheduled Nasdaq halt checks '+(s.halts?'on':'off')];
  if(d.reader==='webull')lines.push(d.stockSource==='webull'?
    'Webull sandbox · local simulations require fresh timestamped books.':'Webull paper reader · stock simulation source unverified.');
  const week=weekSummary(s);
  if(week){
    lines.push(week,...researchWatch.times(s,et),'SEC filings · '+researchWatch.secReport(d));
    const sim=researchWatch.simulation(s);
    if(sim)lines.push(sim.text);
    const alerts=researchWatch.concerns(d);
    if(alerts.length)lines.push('Needs attention · '+alerts.join(', '));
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
  lines.push(...researchWatch.trials(d.trials));
  if(typeof s.previous?.complete==='boolean')lines.push(researchWatch.performance(s.previous));
  else if(s.previous?.report){
    const p=s.previous.report;
    if([p.attempts,p.failures,p.aligned,p.crypto,p.recent,p.stocks].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1500))
      lines.push('Previous run · '+p.attempts+' attempts · '+p.failures+' failed · '+p.aligned+'/'+p.crypto+' aligned crypto · '+p.recent+'/'+p.stocks+' recent stock pairs');
  }
  if(Array.isArray(s.sessions)){
    const days=s.sessions.slice(-7).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x?.date)&&
      [x.attempts,x.bothRecent,x.failed,x.gaps].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100)&&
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
      lines.push(entry.symbol+' · '+et(f.lastAt)+' ET'+(s.active&&f.overdue?' · over 20 min ago':'')+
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
  return lines.join('\n');
}
const USAGE = '**Trading Desk**\n- `desk report`: each open trade with P&L, pending orders, recent fills · `desk link`: phone page\n- `desk status` · `desk research` for source coverage, timing and Stop drills\n- `pause desk` / `resume desk`: paper entries off / on\n- `stop desk`, `restart desk`, `start desk`: each asks you to confirm first. Only the latest desk request can be confirmed. Use `cancel desk` to discard it, including an update preview';

module.exports = { preview, consume, brainRead, handle, isDeskCommand, USAGE, liveReport, PHONE_URL, remote };
