// Machine health for Jarvis (owner, Nov 29: "temperature readings from all the machines as status markers, and
// anything else that will help identify physical or other problems").
// Read-only everywhere: Jarvis reads his own Mac, asks the PA PC worker and the tradingserver desk key for their
// one-line `health` readings, and asks Tailscale which machines are online. Nothing is changed on any machine.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const LOG = path.join(os.homedir(), 'hub', 'health.jsonl');
const DESK_KEY = path.join(os.homedir(), '.ssh', 'jarvis_desk_ed25519');
const OK = 'ok', WARN = 'warn', BAD = 'bad', INFO = 'info';
const ICON = { ok: '🟢', warn: '🟡', bad: '🔴', info: '⚪' };

function run(bin, args, timeoutMs = 20000) {
  return new Promise(res => execFile(bin, args, { timeout: timeoutMs, maxBuffer: 4 << 20 }, (e, out, err) => res({ ok: !e, out: String(out || ''), err: String(err || '') })));
}
const parseHealth = text => { const m = /@@health (\{.*\})/.exec(text || ''); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };
const firstBin = list => list.find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const heatLimits = cfg => require('./heat-guard').limits(cfg);
// Thresholds. Overridable in the settings file, e.g. HEALTH_GPU_WARN=80.
const T = cfg => ({
  // Dec 16: Jarvis's own CPU/GPU colours follow the heat guard's warm and hot limits (heat-guard.js), which also does
  // the alerting for them; 83°C was a normal local-AI reading and alerted for nothing.
  gpuWarn: +cfg.HEALTH_GPU_WARN || heatLimits(cfg).warmC, gpuBad: +cfg.HEALTH_GPU_BAD || heatLimits(cfg).hotC,
  cpuWarn: +cfg.HEALTH_CPU_WARN || heatLimits(cfg).warmC, cpuBad: +cfg.HEALTH_CPU_BAD || heatLimits(cfg).hotC,
  diskTempWarn: +cfg.HEALTH_DISK_TEMP_WARN || 60,
  diskFreeWarnPct: +cfg.HEALTH_DISK_FREE_WARN_PCT || 10, diskFreeBadPct: +cfg.HEALTH_DISK_FREE_BAD_PCT || 5,
  memFreeWarnPct: +cfg.HEALTH_MEM_FREE_WARN_PCT || 8,
  backupWarnDays: +cfg.HEALTH_BACKUP_WARN_DAYS || 2, backupBadDays: +cfg.HEALTH_BACKUP_BAD_DAYS || 7,
});
// Owner, Dec 3: show temperatures in Fahrenheit. Readings and alert limits stay in Celsius inside; only the text changes.
const degF = c => `${Math.round(c * 9 / 5 + 32)}°F`;
const tempLevel = (v, warn, bad) => (v == null ? INFO : v >= bad ? BAD : v >= warn ? WARN : OK);
const diskLevel = (freePct, t) => (freePct == null ? INFO : freePct < t.diskFreeBadPct ? BAD : freePct < t.diskFreeWarnPct ? WARN : OK);

// ---------- Jarvis (this Mac) ----------
async function jarvisReadings(cfg, t, maintenanceOnly=false) {
  const r = [];
  const cores = os.cpus().length, load = os.loadavg()[0];
  r.push({ key: 'jarvis.load', label: 'CPU load', value: `${load.toFixed(2)} (${cores} cores)`, level: load > cores * 1.5 ? WARN : OK });
  const mp = await run('/usr/bin/memory_pressure', ['-Q']);
  const free = /free percentage:\s*(\d+)%/i.exec(mp.out);
  r.push({ key: 'jarvis.mem', label: 'Memory free', value: free ? `${free[1]}%` : `${(os.freemem() / 2 ** 30).toFixed(1)} GB`, level: free && +free[1] < t.memFreeWarnPct ? WARN : OK });
  const vol = fs.existsSync('/System/Volumes/Data') ? '/System/Volumes/Data' : '/';
  const df = await run('/bin/df', ['-k', vol]);
  const row = (df.out.split('\n')[1] || '').split(/\s+/);
  if (row.length > 3) { const fp = pct(+row[3], +row[1]); r.push({ key: 'jarvis.disk', label: 'Disk', value: `${Math.round(+row[3] / 2 ** 20)} GB free (${fp}%)`, level: diskLevel(fp, t) }); }
  // Apple Silicon: real temperatures need `macmon` (no admin needed: brew install macmon). Without it, macOS still
  // reports whether it is slowing the chip down because of heat (thermal warning), which is what matters most.
  const macmon = firstBin(['/opt/homebrew/bin/macmon', '/usr/local/bin/macmon']);
  if (macmon) {
    const m = await run(macmon, ['pipe', '-s', '1', '-i', '500'], 15000);
    try {
      const j = JSON.parse(m.out.trim().split('\n').pop());
      const cpu = j.temp && (j.temp.cpu_temp_avg ?? j.temp.cpu), gpu = j.temp && (j.temp.gpu_temp_avg ?? j.temp.gpu);
      if (cpu != null) r.push({ key: 'jarvis.cpuTemp', label: 'CPU temp', value: `${degF(cpu)}`, level: tempLevel(cpu, t.cpuWarn, t.cpuBad), num: cpu });
      if (gpu != null) r.push({ key: 'jarvis.gpuTemp', label: 'GPU temp', value: `${degF(gpu)}`, level: tempLevel(gpu, t.gpuWarn, t.gpuBad), num: gpu });
    } catch {}
  }
  const th = await run('/usr/bin/pmset', ['-g', 'therm']);
  const lvl = /thermal warning level\s*=\s*(\d+)/i.exec(th.out), perf = /performance warning level\s*=\s*(\d+)/i.exec(th.out);
  const hot = (lvl && +lvl[1] > 0) || (perf && +perf[1] > 0);
  const guard = require('./heat-guard').shared();
  if (guard) { const g = guard.status(); r.push({ key: 'jarvis.heat', label: 'Heat level', value: guard.line().replace(/^\S+ /, '') + (g.paused.length ? ` · paused: ${g.paused.join('; ')}` : '') + ' · checked every minute', level: g.effective === 'normal' ? OK : g.effective === 'warm' ? WARN : BAD }); }
  r.push({ key: 'jarvis.thermal', label: 'Heat throttling', value: hot ? `yes (macOS is slowing the chip: ${th.out.trim().split('\n').slice(-2).join('; ')})` : 'none', level: hot ? WARN : OK });
  // A UPS on USB shows up here once it's connected (owner's UPS is on the shopping list).
  // The UPS is listed by model name (e.g. "-CP1500PFCLCDa (id=…) 100%; AC attached"), not the word "UPS".
  const batt = await run('/usr/bin/pmset', ['-g', 'ps']);
  const upsLine = batt.out.split('\n').find(l => /\(id=/.test(l) && !/InternalBattery/i.test(l));
  if (upsLine) {
    const onBatt = /'Battery Power'|'UPS Power'/i.test(batt.out) || /discharging/i.test(upsLine), pc = /(\d+)%/.exec(upsLine);
    r.push({ key: 'jarvis.ups', label: 'UPS', value: `${onBatt ? 'ON BATTERY (power is out)' : 'on wall power'}${pc ? `, ${pc[1]}% charged` : ''}`, level: onBatt ? BAD : OK });
  }
  r.push(await backupReading(t));
  if(maintenanceOnly)return {name:'Jarvis',online:true,readings:r};
  r.push(...await agentReadings(cfg));
  const disk = await run('/usr/bin/du', ['-sk', '/Users/Shared/ollama/models']);
  if (disk.ok) {
    const size = Number.parseInt(disk.out,10) * 1024 / 1e9;
    r.push({key:'jarvis.modelDisk',label:'Model storage',value:size.toFixed(1) + ' GB',level:size > (+cfg.MODEL_DISK_WARN_GB || 100) ? WARN : OK});
  }
  try { r.push(...await require('./model-bakeoff').health(cfg)); }
  catch { r.push({ key: 'jarvis.ollama', label: 'Local AI', value: 'not answering', level: BAD }); }
  const h = os.uptime() / 3600;
  const power = await run('/usr/bin/pmset', ['-g', 'custom']);
  const restart = /autorestart\s+(\d+)/.exec(power.out);
  r.push({ key: 'jarvis.autorestart', label: 'Power-return startup', value: restart ? (restart[1] === '1' ? 'enabled (not a power-cut test)' : 'disabled') : 'not verified', level: restart && restart[1] !== '1' ? WARN : INFO });
  const schedule = await run('/usr/bin/pmset', ['-g', 'sched']);
  r.push({ key: 'jarvis.powerSchedule', label: 'Power schedule', value: schedule.ok ? schedule.out.trim().replace(/\s*\n\s*/g, '; ').slice(0, 500) || 'none reported' : 'not verified', level: INFO });
  r.push({ key: 'jarvis.uptime', label: 'Up', value: h > 48 ? `${Math.round(h / 24)} days` : `${Math.round(h)} h`, level: INFO });
  return { name: 'Jarvis', online: true, readings: r, bootEstimate:Date.now()-Math.floor(os.uptime()*1000) };
}

// Claude Code and Codex on Jarvis must answer `--version` within 20 s (Dec 2: a damaged Claude Code install hung on
// startup for a day and every plan ran out of time; `brew reinstall --cask claude-code` fixed it).
// The fix depends on how the agent was installed: a Homebrew app (Caskroom), a Homebrew package (Cellar) or npm.
function agentFix(bin, agent) {
  let real = bin; try { real = fs.realpathSync(bin); } catch {}
  const cask = /\/Caskroom\/([^/]+)\//.exec(real), cellar = /\/Cellar\/([^/]+)\//.exec(real);
  const npmPkg = /node_modules\/(@[^/]+\/[^/]+|[^@/][^/]*)\//.exec(real);
  const cmd = cask ? `brew reinstall --cask ${cask[1]}` : cellar ? `brew reinstall ${cellar[1]}` : npmPkg ? `npm install -g ${npmPkg[1]}`
    : agent === 'claude' ? 'brew reinstall --cask claude-code' : 'brew reinstall --cask codex';
  return `send \`repair ${agent}\` (or from your admin account: \`${cmd}\`)`;
}
async function agentReadings(cfg) {
  const out = [];
  for (const [agent, label, bins] of [['claude', 'Claude Code', [cfg.CLAUDE_BIN, '/opt/homebrew/bin/claude', '/usr/local/bin/claude']],
    ['codex', 'Codex', [cfg.CODEX_BIN, '/opt/homebrew/bin/codex', '/usr/local/bin/codex']]]) {
    const bin = firstBin(bins.filter(Boolean));
    if (!bin) { out.push({ key: `jarvis.agent.${agent}`, label, value: 'not installed on Jarvis', level: INFO }); continue; }
    const started = Date.now(), v = await run(bin, ['--version'], 20000);
    const ver = (/(\d+\.\d+[\w.-]*)/.exec(v.out) || [])[1];
    if (v.ok && ver) out.push({ key: `jarvis.agent.${agent}`, label, value: `answering (${ver})`, level: OK });
    else out.push({ key: `jarvis.agent.${agent}`, label,
      value: Date.now() - started >= 19000 ? `HUNG on startup, so its plans will run out of time. Fix ${agentFix(bin, agent)}` : `not starting (${(v.err || v.out).trim().slice(0, 100) || 'no output'}). Fix ${agentFix(bin, agent)}`,
      level: BAD });
  }
  return out;
}

// Time Machine to the 8 TB drive (Nov 30). `tmutil status` says whether a backup is running and how far along;
// `tmutil latestbackup` names the newest finished one (…/2026-11-30-183012.backup). Warn after 2 days, bad after 7.
async function backupReading(t) {
  const st = await run('/usr/bin/tmutil', ['status'], 15000);
  const running = /Running\s*=\s*1/.test(st.out);
  const pctRaw = /Percent\s*=\s*"?([\d.]+)"?/.exec(st.out), pct = pctRaw ? Math.round(parseFloat(pctRaw[1]) * (parseFloat(pctRaw[1]) <= 1 ? 100 : 1)) : null;
  const phase = (/BackupPhase\s*=\s*(\w+)/.exec(st.out) || [])[1];
  const lb = await run('/usr/bin/tmutil', ['latestbackup'], 15000);
  const m = /(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(lb.out);
  let last = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
  if (!last) { // fallback that needs no special permission: Time Machine's own record of finished backups
    const d = await run('/usr/bin/defaults', ['read', '/Library/Preferences/com.apple.TimeMachine'], 10000);
    const dates = [...d.out.matchAll(/"?(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} [+-]\d{4})"?/g)].map(x => Date.parse(x[1].replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2'))).filter(x => !isNaN(x));
    if (dates.length) last = new Date(Math.max(...dates));
  }
  const running_ = running ? `backing up now${pct != null && pct >= 0 ? ` (${pct}%)` : phase ? ` (${phase.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()})` : ''}` : '';
  if (last) {
    const h = (Date.now() - last) / 36e5;
    const when = h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
    return { key: 'jarvis.backup', label: 'Backup', value: `last finished ${when}${running_ ? `; ${running_}` : ''}`, level: h > (t.backupBadDays * 24) ? BAD : h > (t.backupWarnDays * 24) ? WARN : OK };
  }
  if (running) return { key: 'jarvis.backup', label: 'Backup', value: `first backup ${running_.replace('backing up now', 'in progress')}`, level: INFO };
  if (/permission|not permitted|Full Disk Access/i.test(lb.err + lb.out)) return { key: 'jarvis.backup', label: 'Backup', value: "can't read Time Machine (needs Full Disk Access for Jarvis)", level: INFO };
  if (!fs.existsSync('/Volumes/JarvisTM')) return { key: 'jarvis.backup', label: 'Backup', value: 'backup drive JarvisTM is not connected', level: WARN };
  return { key: 'jarvis.backup', label: 'Backup', value: 'no finished backup yet', level: WARN };
}

// ---------- PA PC (worker `health`) ----------
async function paPcReadings(cfg, t, workerOp) {
  const out = await workerOp('health', cfg, 60000);
  const j = parseHealth(out);
  if (!j) return { name: 'PA PC', online: false, readings: [], note: /skipped|refused|not set up|Not an allowed/i.test(out) ? (/Not an allowed/i.test(out) ? 'worker not updated yet (it updates itself after the next `update`)' : 'not reachable (asleep, off or offline?)') : 'no reading' };
  return { name: 'PA PC', online: true, readings: pcReadings(j, t, 'pa'), bootEstimate:j.bootTimeMs };
}

// The readings a Windows PC reports (PA PC worker `health`, FL PC push). PA-only fields simply aren't there for others.
function pcReadings(j, t, P) {
  const r = [];
  if (j.gpu) r.push({ key: P + '.gpuTemp', label: `GPU temp (${j.gpu.name.replace(/^NVIDIA GeForce /, '')})`, value: `${degF(j.gpu.temp)}, ${j.gpu.util}% busy, ${Math.round(j.gpu.memUsed / 1024 * 10) / 10}/${Math.round(j.gpu.memTotal / 1024)} GB VRAM`, level: tempLevel(j.gpu.temp, t.gpuWarn, t.gpuBad), num: j.gpu.temp });
  if (j.cpuLoad != null) r.push({ key: P + '.load', label: 'CPU load', value: `${j.cpuLoad}%`, level: OK });
  if (j.memFreeGB != null) { const fp = pct(j.memFreeGB, j.memTotalGB); r.push({ key: P + '.mem', label: 'Memory free', value: `${j.memFreeGB} of ${j.memTotalGB} GB`, level: fp != null && fp < t.memFreeWarnPct ? WARN : OK }); }
  for (const v of j.volumes || []) { const fp = pct(v.freeGB, v.sizeGB); r.push({ key: `${P}.vol.${v.drive}`, label: `Drive ${v.drive.replace(/:$/, '')}`, value: `${v.freeGB} GB free of ${v.sizeGB} (${fp}%)`, level: diskLevel(fp, t) }); }
  for (const d of j.disks || []) {
    const bad = d.health && d.health !== 'Healthy';
    const hot = d.temp != null && d.temp >= t.diskTempWarn;
    r.push({ key: `${P}.disk.${d.name}`, label: `Drive health (${d.name})`, value: `${d.health || '?'}${d.temp != null ? `, ${degF(d.temp)}` : ''}${d.wear != null ? `, ${d.wear}% worn` : ''}`, level: bad ? BAD : hot || (d.wear != null && d.wear >= 80) ? WARN : OK });
  }
  if (Array.isArray(j.board) && j.board.length) r.push({ key: P + '.board', label: 'Board sensors', value: `${j.board.map(degF).join('/')} (motherboard, not the CPU)`, level: INFO });
  if ('desktopUser' in j) r.push(j.desktopUser
    ? { key: P + '.desktop', label: 'Signed in', value: 'yes (Codex jobs run here)', level: OK }
    : { key: P + '.desktop', label: 'Signed in', value: 'no desktop user reported; desktop-dependent Codex work is unavailable. Check automatic sign-in or verified remote desktop access.', level: WARN });
  if ('claudeVersion' in j) {
    const v = String(j.claudeVersion), ok = /^\d+\.\d+(?:\.\d+)?$/.test(v);
    r.push({key:P+'.claude',label:'Claude Code',value:ok ? 'version '+v+' (sign-in untested)' :
      v==='missing'?'not found in worker session':v==='HUNG'?'version check timed out':'version check failed',level:ok?OK:WARN});
  }
  if ('codexVersion' in j) {
    const v = String(j.codexVersion || ''), ver = (/(\d+\.\d+[\w.-]*)/.exec(v) || [])[1];
    r.push(ver ? { key: P + '.codex', label: 'Codex', value: `answering (${ver})`, level: OK }
      : { key: P + '.codex', label: 'Codex', value: `${v === 'missing' ? 'NOT FOUND' : v === 'HUNG' ? 'HUNG on startup' : `not starting (${v.slice(0, 80)})`}: Sixes and Crease plans will fail. Fix on the PA PC desktop: \`npm install -g @openai/codex\``, level: BAD });
  }
  if ('codexRunner' in j) r.push(j.codexRunner
    ? { key: P + '.codexRunner', label: 'Codex runner', value: j.codexRunnerState === 'Disabled' ? 'DISABLED' : 'registered (file access not tested)', level: j.codexRunnerState === 'Disabled' ? BAD : INFO }
    : { key: P + '.codexRunner', label: 'Codex runner', value: 'MISSING: Codex plans on Sixes and Crease run blind (the sandbox fails over SSH). Register the JarvisCodexRunner task from the PA PC desktop', level: BAD });
  if (P === 'pa') r.push({ key: P + '.autologon', label: 'Automatic sign-in', value: j.autoLogonEnabled === true ? 'enabled (next boot not tested)' : j.autoLogonEnabled === false ? 'disabled' : 'not reported by this worker', level: j.autoLogonEnabled === false ? WARN : INFO });
  if (P === 'pa') r.push({ key: P + '.sshStartup', label: 'SSH startup', ready:j.sshStartMode==='Auto' && j.sshState==='Running',
    value: j.sshStartMode ? `${j.sshStartMode}; ${j.sshState || 'state unknown'}` : 'not reported by this worker', level: j.sshStartMode && j.sshStartMode !== 'Auto' ? WARN : INFO });
  const missing=require('./software-updates').restartGaps(j);
  const flagsClear=j.restartSignals?.wu===false&&j.restartSignals?.cbs===false;
  const desktop=j.restartSignals?.desktop;
  const detail=(flagsClear&&missing?' · both registry flags clear.':'')+
    (desktop==='unavailable'?' Desktop check unavailable.':'')+
    (missing?' Check Windows Update before another restart.':'');
  const minutes=Number.isSafeInteger(j.uptimeMinutes)&&j.uptimeMinutes>=0?j.uptimeMinutes:null;
  r.push({ key: P + '.reboot', label: 'Windows restart', value: j.rebootPending === true ? 'pending' :
    j.rebootPending === false ? 'no restart flag (updates checked separately)' : 'unknown' + (missing ? ' (missing ' + missing + ')' : '')+detail, level: j.rebootPending === false ? INFO : WARN, restart:typeof j.rebootPending==='boolean'?j.rebootPending:null });
  if(desktop==='verified')r.at(-1).value+=' · Windows Update checked on desktop';
  if (j.uptimeHours != null) r.push({ key: P + '.uptime', label: 'Up', value: minutes!==null&&minutes<60 ? minutes+' min' : j.uptimeHours<1 ? 'under 1 h' : j.uptimeHours > 48 ? `${Math.round(j.uptimeHours / 24)} days` : `${Math.round(j.uptimeHours)} h`, level: INFO });
  return r;
}

// ---------- FL PC (pushes its own readings; nothing on it listens) ----------
// fl-pc/jarvis-health-push.ps1 sends a reading every 10 minutes through health-intake.js. No report for 25 minutes
// means it is asleep, off or offline, which is normal when the owner isn't in Florida.
function flPcReadings(t, { latest = require('./health-intake').latest, now = Date.now() } = {}) {
  const got = latest('fl-pc');
  if (!got) return { name: 'FL PC', online: false, readings: [], note: 'not set up yet (see `health help`)' };
  const age = now - got.at;
  if (!(age >= 0 && age < 25 * 60e3)) return { name: 'FL PC', online: false, readings: [], note: `off or asleep (normal: it isn't on all the time) · last report ${ago(new Date(got.at).toISOString())}` };
  return { name: 'FL PC', online: true, readings: pcReadings(got.health, t, 'fl'),observed:got.at,
    bootEstimate:estimatedBoot(got.at,got.health.uptimeHours) };
}

// Both push and SSH uptime are rounded to tenths of an hour. Use the earliest plausible boot.
function estimatedBoot(at,hours){
  return Number.isFinite(hours)&&hours>=0?at-Math.ceil((hours+0.05)*3600000):null;
}


// ---------- tradingserver (desk key `health`) ----------
async function tradingReadings(cfg, t) {
  const host = cfg.DESK_SSH_HOST || '100.111.197.47';
  if (!fs.existsSync(DESK_KEY)) return { name: 'tradingserver', online: false, readings: [], note: 'desk key not set up on Jarvis' };
  const res = await run('/usr/bin/ssh', ['-i', DESK_KEY, '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'ConnectTimeout=10', `epondboys@${host}`, 'health'], 30000);
  const j = res.ok && parseHealth(res.out);
  if (!j) return { name: 'tradingserver', online: res.ok || /REFUSED/.test(res.out), readings: [], note: /REFUSED/.test(res.out) ? 'online, but its desk script is older and has no health reading yet (one-time install: see `health help`)' : 'not reachable over Tailscale' };
  if(j.machine!=='tradingserver')return {name:'tradingserver',online:false,readings:[],note:'unexpected server response'};
  const r = [];
  if (j.cpuTemp != null) r.push({ key: 'ts.cpuTemp', label: 'CPU temp', value: `${degF(j.cpuTemp)}`, level: tempLevel(j.cpuTemp, t.cpuWarn, t.cpuBad), num: j.cpuTemp });
  if (j.load != null) r.push({ key: 'ts.load', label: 'CPU load', value: `${j.load} (${j.cores} cores)`, level: j.cores && j.load > j.cores * 2 ? WARN : OK });
  if (j.memTotalKB) { const fp = pct(j.memFreeKB, j.memTotalKB); r.push({ key: 'ts.mem', label: 'Memory free', value: `${(j.memFreeKB / 2 ** 20).toFixed(1)} of ${(j.memTotalKB / 2 ** 20).toFixed(1)} GB (${fp}%)`, level: fp < t.memFreeWarnPct ? WARN : OK }); }
  if (j.diskSizeKB) { const fp = pct(j.diskFreeKB, j.diskSizeKB); r.push({ key: 'ts.disk', label: 'Disk', value: `${Math.round(j.diskFreeKB / 2 ** 20)} GB free (${fp}%)`, level: diskLevel(fp, t) }); }
  const estimate=estimatedBoot(Date.now(),j.uptimeHours);
  const bootEstimate=estimate&&Number.isSafeInteger(j.bootSeconds)&&j.bootSeconds*1000<=Date.now()&&
    Math.abs(j.bootSeconds*1000-estimate)<420000?j.bootSeconds*1000:estimate;
  const desk=['active','inactive','failed','activating','deactivating'].includes(j.desk)?j.desk:'unknown';
  r.push({ key: 'ts.desk', label: 'Desk service', value: desk, level: desk === 'active' ? OK : WARN });
  let recovery;
  if (j.uptimeHours != null) r.push({ key: 'ts.uptime', label: 'Up', value: j.uptimeHours > 48 ? `${Math.round(j.uptimeHours / 24)} days` : `${Math.round(j.uptimeHours)} h`, level: INFO });
  if(j.desk==='active')r.push(await require('./desk-research').health(cfg,require('./desk').remote,m=>{
    const {summary,counts,restart}=require('./software-updates').ubuntuFacts(m);
    r.push({key:'ts.packages',label:'Ubuntu',level:restart===true?WARN:INFO,value:summary,counts,restart});
  },status=>{recovery=status.recovery;r.push(paperStatus(status));}));
  r.splice(r.findIndex(x=>x.key==='ts.desk')+1,0,startupStatus(j,recovery));
  if(j.desk==='active'&&!r.some(x=>x.key==='ts.paper'))r.push(paperStatus(null));
  if(j.desk==='active'&&!r.some(x=>x.key==='ts.packages'))
    r.push({key:'ts.packages',label:'Ubuntu',level:INFO,value:'restart and packages unknown',restart:null});
  return { name: 'tradingserver', online: true, readings: r, bootEstimate };
}

function startupStatus(j,recovery,now=Date.now()){
  const keys={deskEnabled:'desk startup',gatewayActive:'gateway service',gatewayEnabled:'gateway startup',
    linger:'user services after logout',tailscaleActive:'Tailscale service',tailscaleEnabled:'Tailscale startup'};
  // The installed health helper may predate these fields. Use one complete,
  // current source. Never fill in individual flags or overrule a failure.
  const legacy=Object.keys(keys).every(k=>j[k]===undefined);
  const recent=Number.isSafeInteger(recovery?.at)&&recovery.at<=now&&now-recovery.at<=30000;
  const fallback=legacy&&recent;
  const missing=Object.keys(keys).filter(k=>(fallback?recovery[k]:j[k])!==true||
    recent&&recovery[k]===false);
  const unknown=legacy&&!recent;
  return {key:'ts.startup',label:'Server recovery',level:unknown?INFO:missing.length?WARN:OK,
    value:unknown?'startup settings unverified · refresh the read-only desk helper':
      missing.length?'verify '+missing.map(k=>keys[k]).join(', '):
      'desk, gateway, user services and Tailscale startup checks passed'+(fallback?' via desk status':'')};
}
function paperStatus(status){
  const d=status?.desk;
  const paper=status?.running===true&&d?.mode==='paper';
  const control=paper&&status.hardOff===false&&d.stopped===false&&typeof d.entriesEnabled==='boolean';
  const value=!paper?'paper mode unverified':!control?'paper mode · check Stop and entry controls':
    d.entriesEnabled?'paper mode · entries on':'paper mode · entries off';
  return {key:'ts.paper',label:'Desk API',value,level:control?OK:WARN};
}

// Check just the two hosts involved in an app batch. No model probes, desk calls or cached PA results.
async function maintenanceHealth(cfg,workerOp){
  const t=T(cfg);
  const machines=await Promise.all([jarvisReadings(cfg,t,true),paPcReadings(cfg,t,workerOp)]);
  return {at:new Date().toISOString(),machines};
}

// ---------- Tailscale: who is online (covers the FL PC and phones too) ----------
async function tailscalePeers(cfg) {
  const bin = firstBin([cfg.TAILSCALE_BIN, '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale'].filter(Boolean));
  if (!bin) return null;
  const res = await run(bin, ['status', '--json'], 15000);
  try {
    const j = JSON.parse(res.out);
    return Object.values(j.Peer || {}).map(p => ({ name: (String(p.DNSName || '').split('.')[0] || p.HostName || '?'), /* console name (fl-pc), not the device's own (localhost) */ online: !!p.Online, lastSeen: p.LastSeen, os: p.OS }));
  } catch { return null; }
}
const ago = iso => { const ms = Date.now() - Date.parse(iso); if (!iso || isNaN(ms) || ms < 0 || iso.startsWith('0001')) return 'never'; const h = ms / 36e5; return h < 1 ? `${Math.round(ms / 6e4)} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`; };

// ---------- collect, format, alert ----------
async function collect(cfg, workerOp) {
  const t = T(cfg);
  const settle = async (p, name) => { try { return await p; } catch (e) { return { name, online: false, readings: [], note: `check failed: ${e.message.slice(0, 120)}` }; } };
  const [jarvis, pa, ts, peers] = await Promise.all([settle(jarvisReadings(cfg, t), 'Jarvis'), settle(paPcReadings(cfg, t, workerOp), 'PA PC'), settle(tradingReadings(cfg, t), 'tradingserver'), tailscalePeers(cfg).catch(() => null)]);
  const fl = (() => { try { return flPcReadings(t); } catch (e) { return { name: 'FL PC', online: false, readings: [], note: `check failed: ${e.message.slice(0, 120)}` }; } })();
  const machines = [jarvis, ts, pa, fl];
  // tradingserver must always be up; the PA PC and FL PC may be off on purpose.
  if (!ts.online) ts.readings.push({ key: 'ts.offline', label: 'Not reachable:', value: ts.note || 'offline', level: BAD });
  const result = { at: new Date().toISOString(), machines, peers };
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, JSON.stringify({ at: result.at, r: machines.flatMap(m => m.readings.filter(x => x.num != null || x.level !== OK).map(x => [x.key, x.num ?? x.value, x.level])) }) + '\n'); } catch {}
  return result;
}
function worst(levels) { return levels.includes(BAD) ? BAD : levels.includes(WARN) ? WARN : OK; }
function ubuntuGap(res){
  return res.machines.some(m=>m.name==='tradingserver'&&(!m.online||
    !m.readings.some(r=>r.key==='ts.packages'&&typeof r.restart==='boolean'&&r.counts)));
}
function format(res) {
  const lines = [`**Machine health**, ${new Date(res.at).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' })}`];
  for (const m of res.machines) {
    const lv = m.online ? worst(m.readings.map(r => r.level)) : (m.name === 'tradingserver' ? BAD : INFO);
    lines.push(`\n${ICON[lv]} **${m.name}**${m.online ? '' : ` · ${m.note || 'offline'}`}`);
    for (const r of m.readings) if (!(r.key === 'ts.offline')) lines.push(`- ${r.level === OK || r.level === INFO ? '' : `${ICON[r.level]} `}${r.label}: ${r.value}`);
  }
  if (res.peers && res.peers.length) {
    lines.push('\n**On Tailscale**');
    lines.push(res.peers.map(p => `${p.online ? '🟢' : '⚪'} ${p.name}${p.online ? '' : ` (last seen ${ago(p.lastSeen)})`}`).join(' · '));
  }
  const notes = res.machines.flatMap(m => m.readings.filter(r => r.level === WARN || r.level === BAD).map(r => `${m.name} ${r.label.toLowerCase()}`));
  lines.push(`\n${notes.length ? `Needs a look: ${notes.join(', ')}.` : ubuntuGap(res)?'Ubuntu readings incomplete.':'Everything is in the normal range.'}`);
  return lines.join('\n');
}
function oneLine(res) {
  if (!res) return null;
  const bad = res.machines.flatMap(m => m.readings.filter(r => r.level === WARN || r.level === BAD).map(r => `${ICON[r.level]} ${m.name}: ${r.label.toLowerCase()} ${r.value}`));
  const temps = res.machines.flatMap(m => m.readings.filter(r => /temp/i.test(r.key)).map(r => `${m.name} ${r.label.replace(/ temp.*$/, '')} ${r.value.split(',')[0]}`));
  return `- Health: ${bad.length ? bad.join('; ') : ubuntuGap(res)?'Ubuntu readings incomplete':'all normal'}${temps.length ? ` (${temps.join(', ')})` : ''}. \`health\` for details.`;
}

// Alerts: a reading that turns warn/bad is posted once; it is posted again only if it is still wrong 6 hours later,
// and "back to normal" is posted when it clears. Problems only: nothing is posted while everything is fine.
const alerted = new Map(); // key -> { level, at }
const HEAT_KEYS = new Set(['jarvis.cpuTemp', 'jarvis.gpuTemp', 'jarvis.thermal', 'jarvis.heat']);
function alerts(res, cooldownMs = 6 * 3600 * 1000, history = alerted) {
  const out = [], seen = new Set();
  for (const m of res.machines) for (const r of m.readings) {
    if (r.level !== WARN && r.level !== BAD) continue;
    // The heat guard posts Jarvis's own heat (hot and emergency only, owner Dec 16), so these never alert here.
    if (HEAT_KEYS.has(r.key) && require('./heat-guard').shared()) continue;
    seen.add(r.key);
    const prev = history.get(r.key);
    const reboot=r.key==='pa.reboot';
    const changed=reboot&&prev&&prev.restart!==r.restart;
    const quiet=reboot&&typeof r.restart!=='boolean'?Math.max(cooldownMs,86400000):cooldownMs;
    if (!prev || changed || (r.level === BAD && prev.level !== BAD) || Date.now() - prev.at > quiet) {
      history.set(r.key, { restart:r.restart,level: r.level, at: Date.now(), what: `${m.name} ${r.label.replace(/:$/, '').toLowerCase()}` });
      out.push(`${ICON[r.level]} **${m.name}**: ${r.label} ${r.value}`);
    }
  }
  // A PC that is off (the FL PC and PA PC aren't on all the time) has no readings: that is not "back to normal".
  const away = new Set(res.machines.filter(m => !m.online).map(m => m.name));
  for (const [k,v] of history) {
    if(seen.has(k)||[...away].some(n=>v.what.startsWith(n+' ')))continue;
    const observed=key=>res.machines.find(m=>m.online&&m.readings.some(r=>r.key===key))?.readings.find(r=>r.key===key);
    if(['ts.packages','pa.reboot','fl.reboot'].includes(k)&&observed(k)?.restart!==false)continue;
    if(['ts.desk','ts.startup','ts.paper','ts.research'].includes(k)&&observed(k)?.level!==OK)continue;
    if(k==='ts.offline'&&!observed('ts.desk'))continue;
    history.delete(k);
    out.push(k==='ts.packages'?'🟢 tradingserver · Ubuntu restart flag cleared. Package status is checked separately.':
      k==='ts.offline'?'🟢 tradingserver · SSH responding again. Desk checks are separate.':
      `🟢 Back to normal: ${v.what}`);
  }
  return out;
}
// Save only the PA restart flag and delivery time, never the machine report.
function alertPublisher(file=path.join(path.dirname(LOG),'pa-restart-alert.json')){
  let history=new Map(),sending=false;
  try{
    const {at,restart}=JSON.parse(fs.readFileSync(file,'utf8'));
    if(Number.isSafeInteger(at)&&at>0&&at<=Date.now()&&(restart===true||restart===null)){
      history.set('pa.reboot',{at,restart,level:WARN,what:'PA PC windows restart'});
    }
  }catch{/* First run or unreadable marker: prefer a fresh warning. */}
  return async function publish(res,send){
    if(sending)return;
    const next=new Map(history);
    const messages=alerts(res,undefined,next);
    if(!messages.length)return;
    sending=true;
    try{
      await send(messages);
      const row=next.get('pa.reboot');
      if(row!==history.get('pa.reboot')){
        try{
          if(row){
            fs.mkdirSync(path.dirname(file),{recursive:true});
            fs.writeFileSync(file,JSON.stringify({at:row.at,restart:row.restart}),{mode:0o600});
          }else fs.rmSync(file,{force:true});
        }catch{/* Keep the in-memory cooldown if disk is unavailable. */}
      }
      history=next;
    }finally{sending=false;}
  };
}
const HELP = [
  '**Health checks**: Jarvis reads every machine every 10 minutes and posts only when something is off (and when it is back to normal).',
  '- `health`: full readings now. `status` shows a one-line summary.',
  '- `recovery check`: fresh readings and recovery settings; does not restart anything or certify end-to-end recovery.',
  '- Jarvis (Mac): real temperatures need `macmon` once, from your admin account: `brew install macmon`. Without it Jarvis still sees heat throttling, memory, disk, Local AI.',
  '- tradingserver: one-time install of the updated desk script, at Jarvis from your admin account, after `update`: `sudo bash /Users/jarvis/projects/server-hub/desk-remote/setup-desk-remote.sh` (safe to rerun).',
  '- FL PC: sends its own readings every 10 minutes (nothing on it listens). One-time setup on the FL PC: `powershell -ExecutionPolicy Bypass -File fl-pc\\setup-health-push.ps1` from the server-hub checkout, then add the line it prints to Jarvis\'s authorized_keys. Off or asleep shows as "no report", not a problem.',
  '- PA PC: updates itself after `update`. Real CPU temperature on Windows needs a sensor driver (e.g. LibreHardwareMonitor); GPU, drives and memory work without it.',
  '- Limits can be changed in the settings file (HEALTH_GPU_WARN, HEALTH_CPU_WARN, HEALTH_DISK_FREE_WARN_PCT, ...).',
].join('\n');

module.exports = { maintenanceHealth, alertPublisher, collect, format, oneLine, alerts, HELP, parseHealth, _test: { startupStatus, paperStatus, paPcReadings, flPcReadings, pcReadings, parseHealth, tempLevel, degF, diskLevel, T } };
