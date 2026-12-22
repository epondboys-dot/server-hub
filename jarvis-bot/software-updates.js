'use strict';
// Software updates scout (owner, Dec 17: "an agent checking and recommending updates for graphics card software, app
// updates etc. across all machines and make it smart"). Owner choices that day: recommend, and install only after the
// owner confirms where that is safe; watch all four machines; a weekly digest plus urgent alerts; the agent picks the
// NVIDIA driver line.
// What each machine reports (read-only everywhere; nothing here installs anything):
//   Jarvis        `softwareupdate -l` (macOS, Command Line Tools) and Ollama's version against its latest release
//   PA PC         worker `updates`: Windows Update (category, severity, restart), winget upgrades, GPU driver
//   FL PC         the same readings, pushed with its health line every 6 hours (fl-pc/jarvis-health-push.ps1)
//   tradingserver desk key `updates`: `apt list --upgradable` (security origin flagged), reboot-required
// The rules decide, not a model: security fixes are urgent; hub-critical tools get a time to do it (Tailscale only at
// the machine, Visual Studio between Sixes builds, tradingserver outside market hours); big version jumps are held;
// Windows feature upgrades and previews are skipped; browsers, launchers and Defender definitions update themselves.
// The GPU driver line follows each machine's role (PA PC builds Unreal: Studio; FL PC games and streams: Game Ready),
// and its age decides whether to update. `software updates skip <name>` stops one until a newer version appears.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFile } = require('child_process');
const DAY = 86400000;
const STATE_DIR = () => path.join(os.homedir(), 'hub', 'software-updates');

// ---------- parsers ----------
function parseMac(text) {
  const items = [];
  for (const m of String(text).matchAll(/^\s*Title: ([^,\n]+), Version: ([^,\n]+),[^\n]*$/gm)) {
    items.push({ name: m[1].trim(), available: m[2].trim(), restart: /Action: restart/i.test(m[0]), recommended: /Recommended: YES/i.test(m[0]) });
  }
  return items;
}
function parseApt(text) {
  const items = [], lines = String(text).split('\n');
  let os = null, reboot = null;
  for (const l of lines) {
    if (/^OS /.test(l)) os = l.slice(3).trim();
    else if (/^REBOOT-REQUIRED (yes|no)$/.test(l)) reboot = l.endsWith('yes');
    const m = /^([\w.+-]+(?::[\w-]+)?)\/(\S+) (\S+) \S+ \[upgradable from: ([^\]]+)\]/.exec(l);
    if (m) items.push({ name: m[1], source: m[2], available: m[3], version: m[4], security: /-security\b/.test(m[2]) });
  }
  return { os, reboot, items };
}
// The Windows collector's JSON line (`@@updates {...}`), cleaned: short strings, capped lists.
const s = (v, n = 120) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '';
function restartGaps(j) {
  if (!j.restartSignals) return '';
  return Object.entries({wu:'Windows Update registry',cbs:'servicing registry',system:'Windows Update system info'})
    .filter(([key])=>typeof j.restartSignals[key]!=='boolean').map(([,name])=>name).join(', ');
}
function cleanWindows(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const list = (a, n) => Array.isArray(a) ? a.slice(0, n).filter(x => x && typeof x === 'object') : [];
  return {
    os: s(j.os, 80), build: s(j.build, 30), rebootPending: typeof j.rebootPending === 'boolean' ? j.rebootPending : null,
    restartSignals: j.restartSignals ? Object.fromEntries(['wu','cbs','system'].map(k=>
      [k,typeof j.restartSignals[k]==='boolean'?j.restartSignals[k]:null])) : null,
    sevenZip: typeof j.sevenZip === 'string' && /^\d+(\.\d+){1,5}$/.test(j.sevenZip) ? j.sevenZip : '',
    bios: s(j.bios, 32).replace(/[^\w .-]/g, ''), biosDate: /^\d{4}-\d\d-\d\d$/.test(j.biosDate) ? j.biosDate : '',
    wuPartial: !!j.wuPartial || !Array.isArray(j.wu) || j.wu.length > 60 || j.wu.some(u => !s(u?.title) || u.error),
    wu: list(j.wu, 60).map(u => ({ title: s(u.title, 200), kb: s(u.kb, 40), cats: Array.isArray(u.cats) ? u.cats.slice(0, 6).map(c => s(c, 40)) : [],
      sev: s(u.sev, 20), reboot: u.reboot === true, driver: u.driver === true, error: u.error ? 'unavailable' : '' })),
    apps: list(j.apps, 200).map(a => ({ name: s(a.name, 80), id: s(a.id, 80), version: s(a.version, 40), available: s(a.available, 40) })),
    appsError: j.appsError || !Array.isArray(j.apps) || j.apps.length > 200 ||
      j.apps.some(a => !s(a?.id) || !s(a?.available)) ? 'incomplete' : '',
    gpu: list(j.gpu, 4).map(g => ({ name: s(g.name, 60), version: s(g.version, 30), date: s(g.date, 10), nv: s(g.nv, 12) })),
  };
}
function parseWindowsLine(text) {
  const m = /@@updates (\{.*\})/.exec(String(text).slice(0, 262144));
  try { return m ? cleanWindows(JSON.parse(m[1])) : null; } catch { return null; }
}

// ---------- versions ----------
const parts = v => String(v || '').replace(/^[<>v ]+/, '').split(/[.\-+ ]/).map(x => parseInt(x, 10));
function change(from, to) {
  const a = parts(from), b = parts(to);
  if (!Number.isFinite(a[0]) || !Number.isFinite(b[0])) return 'unknown';
  if (b[0] !== a[0]) return 'major';
  if ((b[1] || 0) !== (a[1] || 0)) return 'minor';
  return 'patch';
}
const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d > 0; } return false; };
// NVIDIA's Windows driver version 32.0.16.2147 is driver 621.47 (last five digits).
function nvidiaVersion(winVersion) { const d = String(winVersion || '').replace(/\D/g, '').slice(-5); return d.length === 5 ? d.slice(0, 3) + '.' + d.slice(3) : ''; }

// ---------- rules ----------
// Levels: urgent, recommended, hold, later, auto (updates itself), skip.
const KINDS = [
  // Open files or connections from the internet, so old versions are a security risk (Dec 17: 7-Zip 19.00 on the
  // PA PC, years behind, was held as a "big jump"; 7-Zip numbers versions by year).
  [/^(7zip\.7zip|RARLab\.WinRAR|Giorgiosarto\.PeaZip|Adobe\.Acrobat\.Reader|Foxit\.FoxitReader|SumatraPDF\.SumatraPDF|VideoLAN\.VLC|Notepad\+\+\.Notepad\+\+|PuTTY\.PuTTY|WinSCP\.WinSCP|AnyDesk\.AnyDesk|TeamViewer\.TeamViewer|Oracle\.JavaRuntimeEnvironment|Zoom\.Zoom)\b/i, 'exposed'],
  [/^Tailscale\./i, 'network'],
  [/^Microsoft\.(WindowsInstallationAssistant|WindowsPCHealthCheck)$/i, 'feature'],
  [/^Microsoft\.VisualStudio\./i, 'devbig'],
  [/^(ElectronicArts\.EADesktop|Ubisoft\.Connect|Google\.PlayGames|Valve\.Steam|GOG\.Galaxy|Blizzard\.BattleNet|EpicGames\.EpicGamesLauncher)$/i, 'launcher'],
  [/^(Google\.Chrome|Microsoft\.Edge|Mozilla\.Firefox|Microsoft\.Outlook|Discord\.Discord|Microsoft\.Teams|SlackTechnologies\.Slack|Spotify\.Spotify|Zoom\.Zoom|WisprFlow\.WisprFlow)\b/i, 'self'],
  [/^(Git\.Git|GitHub\.cli|GitHub\.GitHubDesktop|OpenJS\.NodeJS|Python\.|Microsoft\.OpenSSH|Microsoft\.PowerShell|Microsoft\.WSL|Docker\.|Gyan\.FFmpeg|OBSProject\.)/i, 'tool'],
  [/^(Microsoft\.VCRedist|Microsoft\.DotNet\.(Runtime|DesktopRuntime|AspNetCore)|Microsoft\.GameInput|Microsoft\.DirectX)/i, 'runtime'],
];
const kindOf = id => (KINDS.find(([re]) => re.test(id)) || [null, 'app'])[1];

function classifyApp(a, machine) {
  const k = kindOf(a.id), c = change(a.version, a.available), item = { machine, name: a.name || a.id, key: a.id, from: a.version, to: a.available, kind: 'app' };
  if (k === 'feature') return { ...item, level: 'skip', why: 'Windows feature-upgrade tool; Windows offers feature upgrades itself when they are ready.' };
  if (k === 'exposed') return c === 'major'
    ? { ...item, level: 'urgent', why: 'far behind, and it opens files or connections from the internet; old versions have known security holes.' }
    : { ...item, level: 'recommended', why: 'opens files or connections from the internet; keep it current.' };
  if (k === 'self') return { ...item, level: 'auto', why: 'updates itself; restart the app.' };
  if (k === 'launcher') return { ...item, level: 'auto', why: 'updates itself when you open it.' };
  if (k === 'network') return { ...item, level: 'recommended', when: 'while you are at the machine', why: 'Jarvis reaches this machine over Tailscale; check it reconnects afterwards.' };
  if (k === 'devbig') return c === 'major' ? { ...item, level: 'hold', why: 'new major Visual Studio; Unreal may not support it yet.' }
    : { ...item, level: 'recommended', when: machine === 'PA PC' ? 'between Sixes builds, after `checkpoint sixes`' : 'when you have 20 minutes', why: 'large update' + (machine === 'PA PC' ? '; Unreal builds use Visual Studio' : '') + '.' };
  if (c === 'major') return { ...item, level: 'hold', why: 'big version jump; read what changed first.' };
  if (!/^\d+(?:\.\d+){1,5}$/.test(a.version) || !/^\d+(?:\.\d+){1,5}$/.test(a.available))
    return { ...item, level: 'later', why: 'verify the installed and offered versions at this PC first.' };
  if (k === 'runtime') return { ...item, level: 'recommended', why: 'runtime update. Close dependent apps first.' };
  return { ...item, level: 'recommended', why: k === 'tool' ? 'dev tool, small update.' : 'small update.' };
}
function classifyWindowsUpdate(u, machine) {
  const item = { machine, name: u.title, key: u.kb ? 'KB' + u.kb : u.title, kind: 'windows', restart: u.reboot, driver: u.driver };
  const cats = (u.cats || []).join('/');
  if (u.driver) return /NVIDIA|AMD|Radeon|Intel.*(Graphics|Display)/i.test(u.title)
    ? { ...item, level: 'hold', why: 'graphics driver through Windows Update usually lags; use the GPU maker\'s driver instead.' }
    : { ...item, level: 'later', why: 'optional device driver; take it only if that device misbehaves.' };
  if (/Definition Updates/i.test(cats) || /Security Intelligence Update/i.test(u.title)) return { ...item, level: 'auto', why: 'Defender updates these itself.' };
  if (/Upgrades/i.test(cats) || /Feature update|Windows 1\d, version/i.test(u.title)) return { ...item, level: 'skip', why: 'Windows feature upgrade; wait until you choose to move.' };
  if (/\bPreview\b/i.test(u.title)) return { ...item, level: 'skip', why: 'preview update; the finished version follows next month.' };
  if (/Security Updates|Critical Updates/i.test(cats) || /^(Critical|Important)$/i.test(u.sev) || /Cumulative Update/i.test(u.title))
    return { ...item, level: 'urgent', why: 'security fixes' + (u.reboot ? '; needs a restart' : '') + '.' };
  return { ...item, level: 'recommended', why: 'Windows update' + (u.reboot ? '; needs a restart' : '') + '.' };
}
function classifyMac(u, currentMajor) {
  const item = { machine: 'Jarvis', name: u.name, key: u.name, to: u.available, kind: 'macos', restart: u.restart };
  if (/^macOS/i.test(u.name) && parts(u.available)[0] !== currentMajor) return { ...item, level: 'hold', why: 'new major macOS; wait for its .1 and for Ollama and Homebrew to support it.' };
  if (/^macOS/i.test(u.name)) return { ...item, level: 'recommended', when: 'overnight when Jarvis is idle (it restarts and comes back by itself)', why: 'macOS point releases carry security fixes.' };
  return { ...item, level: 'recommended', why: u.restart ? 'needs a restart.' : 'no restart.' };
}
function classifyApt(p) {
  const item = { machine: 'tradingserver', name: p.name, key: p.name, from: p.version, to: p.available, kind: 'apt' };
  const when = 'at tradingserver outside market hours, then `desk status`';
  if (p.security) return { ...item, level: 'urgent', when, why: 'security fix.' };
  if (/^linux-(image|generic|headers)/.test(p.name)) return { ...item, level: 'recommended', when, why: 'new kernel; needs a restart.', restart: true };
  return { ...item, level: 'recommended', when, why: 'package update.' };
}
// The driver line follows the machine's role; the driver's age decides whether to update. (Owner: "let the agent decide".)
function gpuAdvice(machine, g, apps = [], now = Date.now()) {
  if (!g || !/NVIDIA/i.test(g.name)) return null;
  const gaming = apps.some(a => /^(ElectronicArts|Ubisoft|Valve|EpicGames|Google\.PlayGames|OBSProject)\./i.test(a.id));
  const line = machine === 'PA PC' ? { name: 'Studio', why: 'Unreal builds need stability' } : gaming ? { name: 'Game Ready', why: 'games and streaming get fixes there first' } : { name: 'Studio', why: 'stability' };
  const v = g.nv || nvidiaVersion(g.version), at = Date.parse(g.date), days = Number.isFinite(at) ? Math.floor((now - at) / DAY) : null;
  const base = { machine, name: `${g.name} driver ${v || g.version}`, key: 'gpu-driver', kind: 'gpu', line: line.name, lineWhy: line.why, days };
  if (days === null) return { ...base, level: 'later', why: 'driver date unknown; check the NVIDIA app.' };
  if (days > 120) return { ...base, level: 'recommended', when: machine === 'PA PC' ? 'between Sixes builds' : 'any time', why: `driver is ${days} days old; install the latest ${line.name} driver from the NVIDIA app.` };
  if (days > 60) return { ...base, level: 'later', why: `driver is ${days} days old; check the NVIDIA app for an update.` };
  return { ...base, level: 'ok', why: `driver is ${days} days old; recent by date.` };
}

// ---------- state: skips and alerts ----------
function readState(dir = STATE_DIR()) { try { return JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')); } catch { return { skips: {}, alerted: {} }; } }
function writeState(st, dir = STATE_DIR()) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'state.json.tmp'), JSON.stringify(st, null, 2), { mode: 0o600 });
  fs.renameSync(path.join(dir, 'state.json.tmp'), path.join(dir, 'state.json'));
}
const id = i => `${i.machine}|${i.key}`;
function applySkips(items, st) {
  return items.map(i => { const v = st.skips?.[id(i)]; return v !== undefined && (v === (i.to || '') || !i.to) ? { ...i, level: 'skip', why: 'you skipped this version.' } : i; });
}
function skip(name, items, dir = STATE_DIR()) {
  const q = String(name || '').toLowerCase().trim();
  if (!q) return 'Usage: `software updates skip <name>` (as written in the report).';
  const hit = items.filter(i => i.level !== 'skip' && (i.name.toLowerCase() === q || String(i.key).toLowerCase() === q || i.name.toLowerCase().includes(q)));
  if (!hit.length) return `Nothing in the last report matches "${name}".`;
  const st = readState(dir);
  st.skips = st.skips || {};
  for (const i of hit) st.skips[id(i)] = i.to || '';
  writeState(st, dir);
  return `Skipped until a newer version appears: ${hit.map(i => `${i.machine} · ${i.name}${i.to ? ' ' + i.to : ''}`).join(', ')}.`;
}

// ---------- report ----------
const ICON = { urgent: '🔴 Urgent', recommended: '🟡 Recommended', hold: '⏸️ Hold for now (big changes)', later: '🕓 Later', auto: '✅ Updates itself', skip: '⏭️ Skipped' };
function label(i) {
  let n = String(i.name);
  if (/^Security Intelligence Update for Microsoft Defender/i.test(n)) return 'Defender definitions';
  const drv = i.driver && /^(.+?) - (.+?) - (\d{1,2}\/\d{1,2}\/\d{4})/.exec(n);
  if (drv) return `${drv[1].replace(/,? (Semiconductor )?(Corp(oration)?|Inc|Co\., Ltd)\.?$/i, '')} ${drv[2]} driver (${drv[3]})`;
  if (i.from && i.to) n = n.replace(/\s*\b\d+(?:\.\d+){1,3}\b/g, '');   // both versions are shown after the name
  return n.replace(/ \((?:64|32)-bit\)$/i, '').replace(/ - KB\d+.*$/, '').replace(/\s+-\s*(?=\(|$)/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 60);
}
const ver = i => i.from && i.to ? ` ${i.from} → ${i.to}` : i.to && !String(i.name).includes(i.to) ? ` ${i.to}` : '';
const plain = i => !i.when && !i.restart && i.kind === 'app';
// A line the owner can paste in PowerShell at that PC: only plain recommended apps, one winget call each.
function paste(list) {
  const numeric=v=>/^\d+(?:\.\d+){1,5}$/.test(v);
  const valid=i=>/^[a-z0-9][a-z0-9.+_-]{0,79}$/i.test(i.key) && numeric(i.from) && numeric(i.to) &&
    i.from.split('.')[0]===i.to.split('.')[0];
  if(!list.length||!list.every(valid))return '';
  const packages=list.map(i=>"'"+i.key+"@"+i.to+"'").join(',');
  if(packages.length>1100)return '';
  return 'Close affected apps first. Paste at the PC (PowerShell): `foreach ($item in @('+packages+
    ')) { $id,$version=$item.Split("@"); winget upgrade --source winget --exact --id $id --version $version --silent --disable-interactivity; if ($LASTEXITCODE -ne 0) { Write-Warning "Stopped at $id ($LASTEXITCODE). Rescan before continuing."; break } }`';
}
function format(result, { now = Date.now() } = {}) {
  const { items = [], notes = [] } = result;
  const when = new Date(result.at ?? now).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const out = [`**Software updates** · checked ${when}`];
  for (const row of result.machines || []) out.push('- ' + row.machine + ' · ' + row.summary);
  if (result.machines) out.push('Driver advice uses age. Vendor firmware and BIOS releases need separate verification.');
  for (const level of ['urgent', 'recommended', 'hold', 'later', 'auto', 'skip']) {
    const here = items.filter(i => i.level === level && i.kind !== 'gpu');
    if (!here.length) continue;
    out.push('', `**${ICON[level]}**`);
    const byMachine = new Map();
    for (const i of here) byMachine.set(i.machine, [...(byMachine.get(i.machine) || []), i]);
    for (const [m, list] of byMachine) {
      const names = l => [...new Set(l.map(label))];
      if (['auto', 'skip'].includes(level)) { out.push(`- ${m}: ${names(list).join(', ')}${level === 'auto' ? ' (open or restart them)' : ''}`); continue; }
      const group = level === 'recommended' ? list.filter(plain) : [], single = list.filter(i => !group.includes(i));
      for (const i of single) out.push(`- ${m} · ${label(i)}${ver(i)}: ${i.why}${i.when ? ` When: ${i.when}.` : ''}`);
      if (group.length) {
        out.push(`- ${m} · ${group.length} small app update${group.length === 1 ? '' : 's'}: ${names(group).join(', ')}.`);
        if (/PC$/.test(m) && paste(group) && !result.machines?.find(row => row.machine === m)?.blockPaste) out.push('  ' + paste(group) + (m === 'PA PC' ? ' Paste it when no Jarvis task is running there (`tasks` shows); tasks use Node and Git.' : ''));
      }
    }
  }
  const gpus = items.filter(i => i.kind === 'gpu');
  if (gpus.length) {
    out.push('', '**🎮 Graphics drivers**');
    for (const g of gpus) out.push(`- ${g.machine} · ${g.name}: ${g.why} Line: ${g.line} (${g.lineWhy}).`);
  }
  if (notes.length) out.push('', 'Partial scan. Resolve missing readings before treating these machines as current.');
  else if (!items.some(i => !['ok', 'auto', 'skip'].includes(i.level))) out.push('', 'No action flagged by the checks that ran.');
  if (notes.length) out.push('', ...notes.map(n => `_${n}_`));
  out.push('', '`update tools` updates Jarvis\'s tools and Homebrew-managed Ollama; `update everything` also the PA PC\'s agent tools. Windows updates: Settings → Windows Update at that PC. `software updates skip <name>` stops one.');
  return out.join('\n');
}

// ---------- collecting ----------
const run = (cmd, args, timeout) => new Promise(resolve => execFile(cmd, args, { timeout, maxBuffer: 1 << 21 }, (e, out, err) => resolve({ ok: !e, out: String(out || ''), err: String(err || e?.message || '') })));
async function jarvis(cfg, deps = {}) {
  const { exec = run, fetchJson } = deps;
  const items = [], notes = [];
  const sw = await exec('/usr/sbin/softwareupdate', ['-l'], 180000);
  const major = parts((await exec('/usr/bin/sw_vers', ['-productVersion'], 10000)).out)[0];
  const offers = parseMac(sw.out);
  if (sw.ok && offers.length && Number.isFinite(major)) items.push(...offers.map(u => classifyMac(u, major)));
  else if (offers.length || !/No new software available/i.test(sw.out + sw.err)) notes.push('Jarvis: Software Update incomplete.');
  const get = fetchJson || (async url => { const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'jarvis-hub' } }); if (!r.ok) throw Error(r.status); return r.json(); });
  try {
    const have = (await get((cfg.OLLAMA_URL || 'http://127.0.0.1:11434') + '/api/version')).version;
    const latest = String((await get('https://api.github.com/repos/ollama/ollama/releases/latest')).tag_name || '').replace(/^v/, '');
    // Dec 17: Jarvis runs the Ollama app as a service (jarvis-ollama/install.sh). The app is never opened, so its own
    // updater never runs, and `update tools` only upgrades a Homebrew Ollama. Say which applies.
    const brew = (deps.exists || fs.existsSync)('/opt/homebrew/bin/ollama');
    if (![have, latest].every(v => /^\d+\.\d+\.\d+$/.test(v))) throw Error('missing version');
    if (newer(have, latest)) items.push({ machine: 'Jarvis', name: 'Ollama', key: 'ollama', from: have, to: latest, kind: 'app', level: 'recommended',
      when: brew ? 'nightly when idle (`update tools` does it now)' : 'at the Mac when no model is busy: put the new Ollama from ollama.com in Applications (don\'t open it), then `sudo launchctl kickstart -k system/com.pondboys.ollama`',
      why: 'local AI runtime; models stay. Send `health` afterwards.' + (brew ? '' : ' It does not update itself here.') });
  } catch { notes.push('Jarvis: could not compare Ollama with its latest release.'); }
  return { items, notes, summary: 'macOS and Ollama' + (notes.length ? ' partially checked' : ' checked') +
    (items.some(i => i.restart) ? ' · restart after installation' : '') };
}
function windows(machine, w, { now = Date.now(), at = null } = {}) {
  if (!w) return { items: [], notes: [`${machine}: no update readings yet.`] };
  const items = [], notes = [];
  if (machine === 'FL PC' && (!Number.isSafeInteger(at) || at > now || now - at > DAY / 2))
    return { items, notes: [machine + ': missing or stale update timestamp. Check the scheduled reporter.'] };
  if (w.wuPartial) notes.push(machine + ': Windows Update incomplete.');
  for (const u of w.wu) if (!u.error && u.title) items.push(classifyWindowsUpdate(u, machine));
  if (w.appsError) notes.push(machine + ': app list incomplete.');
  else for (const a of w.apps) items.push(classifyApp(a, machine));
  if (!w.gpu.length) notes.push(machine + ': graphics driver not reported.');
  if (w.rebootPending == null) notes.push(machine + ': restart status unknown.' + (restartGaps(w) ? ' Missing ' + restartGaps(w) + '.' : ''));
  for (const g of w.gpu) { const adv = gpuAdvice(machine, g, w.apps, now); if (adv) items.push(adv); }
  if (w.rebootPending) items.push({ machine, name: 'Restart', key: 'restart', kind: 'windows', level: 'recommended', why: 'Windows is waiting for a restart to finish installing updates.' + (machine === 'PA PC' ? ' `restart pa pc` in HQ does it.' : '') });
  const summary = [
    at != null && Math.floor((now - at) / 60000) + ' min ago',
    w.build && 'build ' + w.build,
    w.rebootPending == null ? 'restart unknown' : w.rebootPending ? 'restart pending' : 'no restart flag',
    w.wuPartial ? 'Windows scan incomplete' : w.wu.length + ' Windows offers',
    w.appsError ? 'apps unknown' : w.apps.length + ' app offers',
    machine === 'PA PC' && w.sevenZip && '7-Zip executable ' + w.sevenZip,
    w.bios ? 'BIOS ' + w.bios + ' ' + w.biosDate : 'BIOS unreported',
  ].filter(Boolean).join(' · ');
  return { items, notes, summary, at:at??now, blockPaste: w.rebootPending !== false || !!w.appsError,
    restart:w.rebootPending, incomplete:w.wuPartial || !!w.appsError };
}
// A legacy desk key can still read the desk summary. Keep the package inventory
// explicitly partial and never suggest re-provisioning SSH or shutdown access.
async function ubuntuSummary(cfg,remote,now){
  let m;
  try{
    const r=await remote(cfg,'status',12000);
    if(r.ok)m=JSON.parse(r.out)?.maintenance;
  }catch{}
  return ubuntuFacts(m,now);
}
function ubuntuFacts(m,now=Date.now()){
  const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<100000;
  const fresh=Number.isSafeInteger(m?.at)&&m.at<=now&&now-m.at<=DAY;
  const known=fresh&&valid(m.packages)&&valid(m.security)&&m.security<=m.packages;
  const fromList=known&&m.source==='apt-list';
  const age=known?Math.floor((now-m.at)/60000):null;
  const label=fromList?' security label'+(m.security===1?'':'s'):' security';
  const packages=known?(fromList?'Ubuntu package list ':'Ubuntu cached count ')+m.packages+' ('+m.security+label+') · '+age+' min ago':'package count unknown';
  const reboot=m?.reboot===true?'restart pending':m?.reboot===false?'no restart flag':'restart unknown';
  return { items:m?.reboot===true?[ubuntuRestart()]:[],summary:packages+' · '+reboot+' · partial',
    counts:known ? {packages:m.packages, security:m.security, age, at:m.at, fromList} : null, restart:typeof m?.reboot==='boolean'?m.reboot:null,
    notes:[fromList?'tradingserver: counts from the last Ubuntu package check. Verify the list on the server before maintenance.':
      'tradingserver: cached counts can lag behind installs. Verify on the server with `apt list --upgradable`.'] };
}
function ubuntuRestart(){
  return { machine: 'tradingserver', name: 'Restart', key: 'restart', kind: 'apt', level: 'recommended', when: 'outside market hours, then `desk status`', why: 'Ubuntu is waiting for a restart (usually a new kernel).' };
}
async function tradingserver(cfg, { remote, now=Date.now() } = {}) {
  const r = await (remote || require('./desk').remote)(cfg, 'updates', 60000);
  if (/^REFUSED\b/.test(r.out)) return ubuntuSummary(cfg,remote||require('./desk').remote,now);
  if (!r.ok || !r.out) return { items: [], notes: ['tradingserver: did not answer.'] };
  const a = parseApt(r.out), items = a.items.map(classifyApt);
  if (a.reboot) items.push(ubuntuRestart());
  const count = /^APT-COMPLETE (\d+)$/m.exec(r.out);
  const complete = a.os && count && Number(count[1]) === a.items.length && a.reboot !== null;
  // Older helpers can return just a restart flag or omit the end marker. Keep
  // named offers. Otherwise reuse the existing aggregate reader without a write.
  if (!complete && !items.some(i=>i.key!=='restart') && !count && a.os) {
    const extra=await ubuntuSummary(cfg,remote||require('./desk').remote,now);
    if(extra.counts){
      const restart=a.reboot===true||extra.restart===true?true:a.reboot??extra.restart;
      return ubuntuFacts({ ...extra.counts, source:extra.counts.fromList?'apt-list':'', reboot:restart },now);
    }
  }
  return { items, summary: 'cached package lists · ' + (a.reboot == null ? 'restart unknown' : a.reboot ? 'restart pending' : 'no restart flag'),
    restart:a.reboot, notes: complete ? [] : ['tradingserver: incomplete package or restart readings. Refresh the desk helper.'] };
}

async function scanPa(cfg, { busy = () => null, workerOp, now = Date.now(), onPa }) {
  const task = busy();
  if (task) return { deferred: true, items: [], notes: ['PA PC: skipped while ' + (/^T\d+$/.test(task) ? task : 'another task') + ' runs.'] };
  try {
    const out = workerOp ? await workerOp('updates', cfg, 240000) : '';
    const w = parseWindowsLine(out);
    if (w) {
      onPa?.(out);
      return windows('PA PC', w, { now });
    }
    return { items: [], notes: [/Not an allowed worker command/.test(out) ? 'PA PC: the worker updates itself tonight.' : 'PA PC: no update readings.'] };
  } catch { return { items: [], notes: ['PA PC: scan unavailable.'] }; }
}

// Everything, for the report and the urgent check. `parts` lets tests and callers swap collectors.
async function check(cfg, deps = {}) {
  const { flPc, now = Date.now() } = deps;
  const results = await Promise.all([
    (deps.jarvis || jarvis)(cfg, deps).catch(() => ({ items: [], notes: ['Jarvis: scan unavailable.'] })),
    scanPa(cfg, deps),
    (async () => { const r = flPc ? flPc() : null; return windows('FL PC', r ? cleanWindows(r.updates) : null, { now, at: r?.at ?? null }); })().catch(() => ({ items: [], notes: ['FL PC: intake unavailable.'] })),
    (deps.tradingserver || tradingserver)(cfg, deps).catch(() => ({ items: [], notes: ['tradingserver: scan unavailable.'] })),
  ]);
  const st = readState(deps.dir);
  const items = applySkips(results.flatMap(r => r.items), st);
  const machines = ['Jarvis', 'PA PC', 'FL PC', 'tradingserver'].map((machine, i) => ({
    machine, summary: results[i].summary || (results[i].notes.length ? 'scan unavailable' : 'checked'),
    blockPaste: !!results[i].blockPaste,
    ...facts(results[i]),
  }));
  const result = { at: now, deferred: !!results[1].deferred, items, machines, notes: results.flatMap(r => r.notes) };
  try {
    const prior=last(deps.dir);
    if(Array.isArray(prior?.machines)){
      // A long fleet check may finish after a post-boot scan or a new FL push.
      // Keep the newer rows on disk, without changing this caller's preview.
      const snapshot={...result,machines:[...machines]};
      for(const old of prior.machines){
        const index=machines.findIndex(m=>m.machine===old.machine);
        const observed=old.observed??prior.at;
        if(index<0||!Number.isSafeInteger(observed)||observed>Date.now()||
          observed<=(machines[index].observed??now))continue;
        snapshot.machines[index]={...old,observed};
        snapshot.items=snapshot.items.filter(i=>i.machine!==old.machine).concat(prior.items.filter(i=>i.machine===old.machine));
        snapshot.notes=snapshot.notes.filter(n=>!n.startsWith(old.machine+':')).concat(prior.notes.filter(n=>n.startsWith(old.machine+':')));
        if(old.machine==='PA PC')snapshot.deferred=prior.deferred;
      }
      saveSnapshot(snapshot,deps.dir);
    }else saveSnapshot(result,deps.dir);
  } catch {}
  return result;
}
function facts(row) {
  return { partial:!!row.notes.length, incomplete:!!row.incomplete, restart:row.restart??null, counts:row.counts??null,
    observed:row.at??null };
}
function saveSnapshot(result,dir=STATE_DIR()){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,'last.json');
  fs.writeFileSync(file+'.tmp',JSON.stringify(result),{mode:0o600});
  fs.renameSync(file+'.tmp',file);
}
// Always merge into the most recent snapshot after the remote call. A slower
// check must never re-date a different host or replace a newer reading.
function replaceMachine(result,dir,onlyDeferred=false){
  const row=result.machines[0],name=row.machine;
  const prior=last(dir);
  if(onlyDeferred&&!prior?.deferred)return false;
  if(!prior){saveSnapshot(result,dir);return true;}
  if(![prior.items,prior.machines,prior.notes].every(Array.isArray))return false;
  const old=prior.machines.find(m=>m.machine===name);
  if(old && (old.observed??prior.at)>(row.observed??result.at))return false;
  if(!old)prior.machines.push(row);
  else prior.machines=prior.machines.map(m=>m===old?row:m);
  prior.items=prior.items.filter(i=>i.machine!==name).concat(result.items);
  prior.notes=prior.notes.filter(n=>!n.startsWith(name+':')).concat(result.notes);
  if(name==='PA PC')prior.deferred=false;
  saveSnapshot(prior,dir);
  return true;
}
function rememberPa(result,dir){
  replaceMachine(result,dir,true);
}
async function refreshHost(name,cfg,deps){
  const {dir,now=Date.now()}=deps;
  let row;
  if(name==='Jarvis')row=await (deps.jarvis||jarvis)(cfg,deps);
  else if(name==='tradingserver')row=await (deps.tradingserver||tradingserver)(cfg,deps);
  else if(name==='PA PC')row=await scanPa(cfg,deps);
  else if(name==='FL PC'){
    const report=deps.flPc?.();
    row=windows(name,cleanWindows(report?.updates),{now,at:report?.at??null});
  }else return null;
  if(!row?.summary||row.deferred)return null;
  const result={at:now,items:applySkips(row.items,readState(dir)),notes:row.notes,
    machines:[{machine:name,summary:row.summary,blockPaste:!!row.blockPaste,...facts(row),observed:row.at??now}]};
  return replaceMachine(result,dir)?result:null;
}
// Re-read skips at approval time. Never authorize from last.json or a scheduled scan.
async function freshPa(cfg,deps){
  const row=await scanPa(cfg,deps);
  return {machine:'PA PC',...facts(row),items:applySkips(row.items,readState(deps.dir))};
}
function last(dir = STATE_DIR()) { try { return JSON.parse(fs.readFileSync(path.join(dir, 'last.json'), 'utf8')); } catch { return null; } }
// Urgent items not announced before (each version once).
function newUrgent(result, dir = STATE_DIR(), delivered = true) {
  const st = readState(dir); st.alerted = st.alerted || {};
  const fresh = result.items.filter(i => i.level === 'urgent' && st.alerted[id(i)] !== (i.to || i.name));
  const counts=result.machines?.find(m=>m.machine==='tradingserver')?.counts;
  const countKey='tradingserver|aggregate-security';
  const announce=counts?.security>0 && st.alerted[countKey]!==counts.security;
  const changed=counts && counts.security!==st.alerted[countKey];
  if(changed)st.alerted[countKey]=counts.security;
  for (const i of fresh) st.alerted[id(i)] = i.to || i.name;
  if (delivered && (changed||fresh.length)) writeState(st, dir);
  if (!fresh.length && !announce) return null;
  return ['🔴 **Urgent updates**', ...fresh.map(i => `- ${i.machine} · ${label(i)}${ver(i)}: ${i.why}${i.when ? ` When: ${i.when}.` : ''}`),
    ...(announce?['- tradingserver · '+counts.security+' security labels in cached counts. Confirm package names on the server.']:[]),
    'Full list: `software updates`.'].join('\n');
}

// If the PA worker was busy, finish just that part after work ends. Never replay an install.
function scheduled(dir = STATE_DIR(), clock = Date.now, briefing = () => '') {
  let checking = false;
  async function publish(result, digest, post, raw) {
    const text = digest ? [briefing(result),format(result)].filter(Boolean).join('\n\n') : newUrgent(result, dir, false);
    const row=result.machines.find(m=>m.machine==='PA PC');
    const prior=readState(dir).suggestedApps||{};
    const fresh=raw?require('./machine-maintenance').candidates(row,result.items,raw)
      .filter(i=>prior[i.id]!==i.to):[];
    const hint=fresh.length?'PA PC · Closed apps with new offers · '+fresh.map(i=>i.id+' → '+i.to).join(', ')+
      '. Send `maintenance` for current checks and a fresh approval. Nothing scheduled.':'';
    if (text||hint) await post([text,hint].filter(Boolean).join('\n\n'));
    if(fresh.length){
      const state=readState(dir);
      state.suggestedApps={...state.suggestedApps,...Object.fromEntries(fresh.map(i=>[i.id,i.to]))};
      writeState(state,dir);
    }
    newUrgent(result, dir);
    // A restricted reader can return a fresh, counted apt list without
    // naming packages. Track delivery separately from installation readiness.
    const server=result.machines.find(m=>m.machine==='tradingserver');
    if(result.notes.length===1 && result.notes[0].startsWith('tradingserver:') &&
       server?.counts?.fromList && typeof server.restart==='boolean' &&
       !result.deferred && result.machines.length===4 &&
       result.machines.every(m=>m===server || !m.partial && !m.incomplete))
      return 'counts-only';
    return result.notes.length ? 'partial' : 'complete';
  }
  async function run(cfg, deps, digest, post) {
    let raw;
    const result = await check(cfg, { ...deps, dir, onPa:out=>{raw=out;} });
    if (result.deferred) {
      const state = readState(dir);
      state.paDue = { until: clock() + DAY / 2, digest: digest || !!state.paDue?.digest };
      writeState(state, dir);
      result.notes.push('PA PC: I will check again when idle within 12 hours.');
    }
    return publish(result, digest, post,raw);
  }
  async function tick(cfg, deps, post) {
    if (checking || cfg.SOFTWARE_UPDATES === 'off') return;
    const state = readState(dir), due = state.paDue;
    if (!due) return;
    if (clock() >= due.until) {
      delete state.paDue;
      writeState(state, dir);
      return;
    }
    if (deps.busy() || clock() < due.next) return;
    checking = true;
    try {
      due.next = clock() + 15 * 60000;
      writeState(state, dir);
      let raw;
      const pa = await scanPa(cfg, {...deps,now:clock(),onPa:out=>{raw=out;}});
      if (pa.deferred || !pa.summary) return;
      const result = { at: clock(), items: applySkips(pa.items, readState(dir)), notes: pa.notes,
        machines: [{machine:'PA PC', summary:pa.summary, blockPaste:pa.blockPaste,...facts(pa)}] };
      await publish(result, due.digest, post,raw);
      try{rememberPa(result,dir);}catch{/* A missing snapshot must not repeat an alert. */}
      const current = readState(dir);
      if (current.paDue?.until === due.until) {
        delete current.paDue;
        writeState(current, dir);
      }
    } finally { checking = false; }
  }
  return { run, tick };
}
module.exports = { ubuntuFacts, freshPa, refreshHost, scheduled, restartGaps, check, format, last, newUrgent, skip, parseMac, parseApt, parseWindowsLine, cleanWindows, classifyApp, classifyWindowsUpdate, classifyMac, classifyApt, gpuAdvice, nvidiaVersion, change, windows, jarvis, tradingserver };
