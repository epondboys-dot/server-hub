'use strict';
// Heat safety for the Jarvis Mac mini (owner, Dec 16: "safety heat measures based off of safe guidelines ... within
// those parameters, then the safe actions first, then hard emergency actions").
//
// Guidelines it follows:
// - Apple's signal is the macOS thermal state (nominal / fair / serious / critical). Apple: at fair, defer work nobody
//   is waiting for; at serious, cut back; at critical, reduce or stop all work. Apple publishes no chip temperature
//   limit, so temperatures (macmon) are the early warning and the state is the authority.
// - M4/M5 Pro Mac minis commonly run 90-100°C under heavy load; staying above 100°C for long is the usual sign of
//   strain. Levels therefore use temperatures that LAST, never one spike.
//
// Levels (owner-approved Dec 16):
//   normal     below the warm limit                                   full speed
//   warm       ≥ 90°C for 3 min, or macOS "fair"                       background work waits (audits, learning, practice)
//   hot        ≥ 97°C for 2 min, or "serious", or macOS slowing chip   + no new Autopilot builds; HQ is told
//   emergency  ≥ 104°C for 1 min, or "critical"                        local AI, voice and builds on the Mac stop;
//                                                                       new work waits until the owner sends
//                                                                       `heat resume` in Discord
// A level steps down one at a time, after 10 minutes of readings 5°C under its limit. The emergency hold stays until
// the owner resumes it, even after the Mac cools.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFile } = require('node:child_process');

const LEVELS = ['normal', 'warm', 'hot', 'emergency'];
const STATES = ['nominal', 'fair', 'serious', 'critical'];
const ICON = ['🟢', '🟡', '🟠', '🔴'];
const COOLING = 'Jarvis is cooling down after a heat emergency, so local AI, voice and new builds are paused. The owner sends `heat resume` in HQ when it has cooled.';
const HOME = os.homedir();
const FILE = path.join(HOME, 'hub', 'heat.json');
const LOG = path.join(HOME, 'hub', 'heat-log.jsonl');
const degF = c => (c == null ? '?' : `${Math.round(c * 9 / 5 + 32)}°F`);

function limits(cfg = {}) {
  const n = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
  return {
    warmC: n(cfg.HEAT_WARM_C, 90), hotC: n(cfg.HEAT_HOT_C, 97), emergencyC: n(cfg.HEAT_EMERGENCY_C, 104),
    warmFor: 3 * 60e3, hotFor: 2 * 60e3, emergencyFor: 60e3, coolFor: 10 * 60e3, coolMargin: 5,
  };
}
const tempOf = s => { const v = [s.cpu, s.gpu].filter(x => Number.isFinite(x)); return v.length ? Math.max(...v) : null; };

// Did every reading in the last `ms` stay at or above `c`? Needs readings spanning (almost) the whole window, so a
// single hot sample never counts as "for 2 minutes".
function sustained(samples, now, ms, test) {
  const win = samples.filter(s => s.at >= now - ms - 20e3);
  if (!win.length || win[0].at > now - ms + 20e3) return false;
  return win.every(test);
}

// Pure: the next level from recent readings. Rises at once; falls one step after a cool spell.
function judge(samples, now, current = 0, lim = limits()) {
  const last = samples[samples.length - 1];
  if (!last) return { level: current, why: 'no readings yet' };
  const thr = [null, lim.warmC, lim.hotC, lim.emergencyC], hold = [null, lim.warmFor, lim.hotFor, lim.emergencyFor];
  let target = 0, why = 'normal';
  const st = Number.isInteger(last.state) ? last.state : 0;
  if (st > target) { target = st; why = `macOS heat state is ${STATES[st]}`; }
  if (last.throttled && target < 2) { target = 2; why = 'macOS is slowing the chip because of heat'; }
  for (let lv = 3; lv >= 1; lv--) {
    if (lv <= target) break;
    if (sustained(samples, now, hold[lv], s => (tempOf(s) ?? -1) >= thr[lv])) {
      target = lv; why = `chip at ${degF(tempOf(last))} for ${Math.round(hold[lv] / 60e3)} min or more`; break;
    }
  }
  if (target >= current) return { level: target, why: target ? why : 'normal' };
  // Cooling: one step down once the last 10 minutes all sat well under the current level's limit.
  const cool = sustained(samples, now, lim.coolFor, s => {
    const t = tempOf(s);
    return (t == null || t < thr[current] - lim.coolMargin) && (s.state ?? 0) < current && !(s.throttled && current >= 2);
  });
  return cool ? { level: current - 1, why: `cooled: ${degF(tempOf(last))} for 10 minutes` } : { level: current, why: 'still cooling' };
}

// ---------- readings ----------
function run(bin, args, timeout = 15000) {
  return new Promise(res => execFile(bin, args, { timeout, maxBuffer: 4 << 20 }, (e, out) => res(e ? '' : String(out || ''))));
}
const firstBin = list => list.find(p => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } });
// macOS exposes its thermal state only to apps (ProcessInfo.thermalState), so Jarvis compiles a 3-line helper once.
const HELPER_SRC = 'import Foundation\nprint(ProcessInfo.processInfo.thermalState.rawValue)\n';
let helperBuild = null;
function helper(home = HOME) {
  const bin = path.join(home, 'hub', 'bin', 'jarvis-thermal-state');
  if (fs.existsSync(bin)) return Promise.resolve(bin);
  if (process.platform !== 'darwin' || !fs.existsSync('/usr/bin/swiftc')) return Promise.resolve(null);
  return helperBuild ||= (async () => {
    fs.mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
    const src = bin + '.swift';
    fs.writeFileSync(src, HELPER_SRC, { mode: 0o600 });
    await run('/usr/bin/swiftc', ['-O', '-o', bin, src], 180000);
    return fs.existsSync(bin) ? bin : null;
  })().finally(() => { helperBuild = null; });
}
async function readSample(now = Date.now()) {
  const s = { at: now, cpu: null, gpu: null, state: null, throttled: false };
  const macmon = firstBin(['/opt/homebrew/bin/macmon', '/usr/local/bin/macmon']);
  const [mm, therm, bin] = await Promise.all([
    macmon ? run(macmon, ['pipe', '-s', '1', '-i', '500']) : '',
    process.platform === 'darwin' ? run('/usr/bin/pmset', ['-g', 'therm']) : '',
    helper().catch(() => null),
  ]);
  try {
    const t = JSON.parse(mm.trim().split('\n').pop()).temp || {};
    s.cpu = Number.isFinite(t.cpu_temp_avg) ? t.cpu_temp_avg : null;
    s.gpu = Number.isFinite(t.gpu_temp_avg) ? t.gpu_temp_avg : null;
  } catch {}
  const lvl = /thermal warning level\s*=\s*(\d+)/i.exec(therm), perf = /performance warning level\s*=\s*(\d+)/i.exec(therm);
  s.throttled = Boolean((lvl && +lvl[1] > 0) || (perf && +perf[1] > 0));
  if (bin) { const v = Number.parseInt(await run(bin, [], 10000), 10); if (v >= 0 && v <= 3) s.state = v; }
  return s;
}

// ---------- the guard ----------
function create({ cfg = {}, sample = readSample, now = Date.now, file = FILE, log = LOG, onChange = async () => {} } = {}) {
  const lim = limits(cfg);
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const st = { level: LEVELS.indexOf(saved.level) > 0 ? LEVELS.indexOf(saved.level) : 0, hold: saved.hold === true,
    since: saved.since || now(), why: saved.why || 'starting', samples: [], last: null, holdSince: saved.holdSince || null };
  const effective = () => Math.max(st.level, st.hold ? 3 : 0);
  function write() {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ at: now(), level: LEVELS[st.level], hold: st.hold, holdSince: st.holdSince,
        since: st.since, why: st.why, reading: st.last }), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch {}
  }
  function note(entry) { try { fs.appendFileSync(log, JSON.stringify({ at: new Date(now()).toISOString(), ...entry }) + '\n', { mode: 0o600 }); } catch {} }
  async function tick() {
    const s = await sample(now());
    st.last = s;
    st.samples.push(s);
    st.samples = st.samples.filter(x => x.at > now() - 30 * 60e3);
    const before = effective(), from = st.level;
    const j = judge(st.samples, now(), st.level, lim);
    if (j.level !== st.level) { st.level = j.level; st.since = now(); st.why = j.why; }
    if (st.level === 3 && !st.hold) { st.hold = true; st.holdSince = now(); }
    write();
    if (effective() !== before || st.level !== from) {
      note({ from: LEVELS[from], to: LEVELS[st.level], hold: st.hold, why: st.why, cpu: s.cpu, gpu: s.gpu, state: s.state });
      await onChange({ from: before, to: effective(), level: st.level, hold: st.hold, why: st.why, reading: s });
    }
    return status();
  }
  // What each level holds back. "builds" = new agent jobs on the Mac; owner jobs still run when hot.
  const NEEDS = { background: 1, autopilot: 2, builds: 3, 'local-ai': 3, voice: 3 };
  const blocks = kind => effective() >= (NEEDS[kind] ?? 3);
  function resume() {
    if (!st.hold) return { ok: false, text: 'There is no heat hold to clear. `heat` shows the current level.' };
    if (st.level >= 3) return { ok: false, text: `Still too hot to resume (${degF(tempOf(st.last || {}))}, ${st.why}). Jarvis will say when it has cooled.` };
    st.hold = false; st.holdSince = null; write();
    note({ resumed: true, level: LEVELS[st.level] });
    return { ok: true, text: `Heat hold cleared. Level now **${LEVELS[st.level]}**${st.level ? `, so ${paused().join(', ')} still wait` : ''}.` };
  }
  function paused() {
    const e = effective(), out = [];
    if (e >= 1) out.push('background work (agent audits, learning, practice)');
    if (e >= 2) out.push('new Autopilot builds');
    if (e >= 3) out.push('local AI, voice and new builds on the Mac');
    return out;
  }
  function status() {
    return { level: LEVELS[st.level], effective: LEVELS[effective()], hold: st.hold, holdSince: st.holdSince, since: st.since,
      why: st.why, reading: st.last, paused: paused(), limits: lim };
  }
  function line() {
    const r = st.last || {}, e = effective();
    return `${ICON[e]} ${LEVELS[e]}${st.hold && st.level < 3 ? ' (emergency hold until `heat resume`)' : ''} · CPU ${degF(r.cpu)}, GPU ${degF(r.gpu)}` +
      `${Number.isInteger(r.state) ? `, macOS ${STATES[r.state]}` : ''}${r.throttled ? ', chip slowed for heat' : ''}`;
  }
  function text() {
    const s = status(), F = c => degF(c);
    return [`🌡️ **Jarvis heat:** ${line()}`,
      s.paused.length ? `Paused: ${s.paused.join('; ')}.` : 'Nothing is paused for heat.',
      `Since ${new Date(s.since).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })} · ${s.why}.`,
      `Levels: warm at ${F(lim.warmC)} for 3 min or macOS "fair" · hot at ${F(lim.hotC)} for 2 min, "serious" or chip slowed · emergency at ${F(lim.emergencyC)} for 1 min or "critical". Checked every minute.`,
    ].join('\n');
  }
  let timer = null;
  function start(everyMs = 60e3) {
    if (timer) return;
    const loop = () => tick().catch(e => console.error('heat guard:', e.message)).finally(() => { timer = setTimeout(loop, everyMs); timer.unref?.(); });
    loop();
  }
  function stop() { clearTimeout(timer); timer = null; }
  return { tick, blocks, resume, status, text, line, start, stop, effective };
}

// For other processes (the nightly learning run): the bot's last level, or a quick reading of its own when the bot's
// file is older than 3 minutes.
async function currentLevel({ file = FILE, cfg = {}, sample = readSample, now = Date.now } = {}) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (now() - j.at < 3 * 60e3) return Math.max(LEVELS.indexOf(j.level), j.hold ? 3 : 0);
  } catch {}
  const s = await sample(now()), lim = limits(cfg), t = tempOf(s) ?? -1;
  return Math.max(s.state ?? 0, s.throttled ? 2 : 0, t >= lim.emergencyC ? 3 : t >= lim.hotC ? 2 : t >= lim.warmC ? 1 : 0);
}

// Every local-AI call in this process goes through fetch: in an emergency new calls are refused and calls in flight
// are aborted, which makes Ollama stop generating.
const inflight = new Set();
let installed = null;
function guardFetch(guard, host = 'http://127.0.0.1:11434') {
  if (installed) { installed.guard = guard; return; }
  const original = globalThis.fetch;
  installed = { guard, original };
  const local = new RegExp('^' + host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/api/(?:chat|generate|embed|embeddings)\\b');
  globalThis.fetch = async function (input, init = {}) {
    const url = String(input?.url || input);
    if (!local.test(url)) return original(input, init);
    if (installed.guard?.blocks('local-ai')) throw Error(COOLING);
    const ctl = new AbortController();
    inflight.add(ctl);
    try { return await original(input, { ...init, signal: init.signal ? AbortSignal.any([init.signal, ctl.signal]) : ctl.signal }); }
    finally { inflight.delete(ctl); }
  };
}
function abortLocal() { const n = inflight.size; for (const c of inflight) c.abort(Error(COOLING)); inflight.clear(); return n; }
async function unloadModels(host = 'http://127.0.0.1:11434') {
  const f = installed?.original || globalThis.fetch, done = [];
  try {
    const ps = await (await f(host + '/api/ps', { signal: AbortSignal.timeout(5000) })).json();
    for (const m of ps.models || []) {
      await f(host + '/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: m.name, keep_alive: 0 }), signal: AbortSignal.timeout(20000) }).catch(() => {});
      done.push(m.name);
    }
  } catch {}
  return done;
}

let shared = null;
module.exports = { create, judge, limits, readSample, currentLevel, guardFetch, abortLocal, unloadModels, degF, LEVELS, STATES, COOLING,
  shared: () => shared, setShared: g => { shared = g; return g; },
  blocks: kind => Boolean(shared?.blocks(kind)) };
