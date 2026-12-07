'use strict';
// `x3 status` (owner, Dec 7): is the X3 bot running on Jarvis, since when, which version, and recent errors.
// Read-only. The X3 bot runs as the same user as Jarvis (LaunchDaemon com.pondboys.x3-bot), so its process,
// git copy and log files are all readable here without sudo.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const HOME = process.env.HOME || '/Users/jarvis';
const DEFAULTS = {
  repo: path.join(HOME, 'projects', 'x3-discord-admin-ai'),
  log: path.join(HOME, 'hub', 'x3-data', 'x3-bot.log'),
  outLog: path.join(HOME, 'hub', 'x3-data', 'x3-bot.out.log'),
  label: 'system/com.pondboys.x3-bot',
};
const run = (bin, args) => { try { return execFileSync(bin, args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };

// Last `bytes` of a file, without reading a big log whole.
function tail(file, bytes = 512 * 1024) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size, start = Math.max(0, size - bytes), buf = Buffer.alloc(size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      const text = buf.toString('utf8');
      return start ? text.slice(text.indexOf('\n') + 1) : text;
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

// Log lines look like "2026-12-07T10:00:00-0500 ERROR discord.client message".
function recentErrors(logText, now = Date.now(), hours = 24) {
  const out = [];
  for (const line of String(logText).split('\n')) {
    const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})([+-]\d{4}|Z)? (ERROR|CRITICAL) (\S+) (.*)$/.exec(line);
    if (!m) continue;
    const tz = !m[2] || m[2] === 'Z' ? 'Z' : `${m[2].slice(0, 3)}:${m[2].slice(3)}`;
    const at = Date.parse(m[1] + tz);
    if (Number.isFinite(at) && now - at <= hours * 3600e3) out.push({ at, level: m[3], where: m[4], text: m[5].slice(0, 160) });
  }
  return out;
}

function ago(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
}

// ps etime: [[dd-]hh:]mm:ss -> ms
function etimeMs(s) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(String(s).trim());
  return m ? ((+(m[1] || 0) * 24 + +(m[2] || 0)) * 60 + +m[3]) * 60000 + +m[4] * 1000 : null;
}

function collect(opts = {}) {
  const o = { ...DEFAULTS, ...opts }, exec = o.exec || run, now = o.now || Date.now();
  const r = { installed: fs.existsSync(o.repo) };
  const lc = exec('/bin/launchctl', ['print', o.label]);
  const pidLc = /\bpid = (\d+)/.exec(lc), lastExit = /last exit code = (\S+)/.exec(lc), runs = /\bruns = (\d+)/.exec(lc);
  let pid = pidLc ? pidLc[1] : (exec('/usr/bin/pgrep', ['-f', `${o.repo}/.venv/bin/python run_bot.py`]).trim().split('\n')[0] || '');
  r.loaded = !!lc; r.running = /^\d+$/.test(pid); r.pid = r.running ? pid : null;
  r.uptimeMs = r.running ? etimeMs(exec('/bin/ps', ['-o', 'etime=', '-p', pid])) : null;
  r.runs = runs ? +runs[1] : null; r.lastExit = lastExit ? lastExit[1] : null;
  r.version = exec('/usr/bin/git', ['-C', o.repo, 'log', '-1', '--format=%h %s (%cr)']).trim() || null;
  r.errors = recentErrors(tail(o.log), now);
  if (!r.running) r.lastOutput = tail(o.outLog, 8 * 1024).trim().split('\n').slice(-5).map(l => l.slice(0, 200));
  return r;
}

let mask = s => s; try { mask = require('./training').mask; } catch {}

function format(r) {
  if (!r.installed) return '**X3 bot**: not installed on Jarvis.';
  const lines = ['**X3 bot on Jarvis**'];
  if (r.running) lines.push(`🟢 Running${r.uptimeMs != null ? ` for ${ago(r.uptimeMs)}` : ''}${r.runs > 1 ? ` (restarted ${r.runs - 1} time${r.runs === 2 ? '' : 's'} since Jarvis booted)` : ''}.`);
  else lines.push(`🔴 Not running${r.loaded ? '' : ' (its start-at-boot service is not loaded)'}${r.lastExit && r.lastExit !== '0' ? `; last exit code ${r.lastExit}` : ''}.`);
  if (r.version) lines.push(`Version: ${r.version}`);
  if (!r.errors.length) lines.push('No errors in the last 24 h.');
  else {
    lines.push(`${r.errors.length} error${r.errors.length === 1 ? '' : 's'} in the last 24 h. Latest:`);
    for (const e of r.errors.slice(-3)) lines.push(`- ${new Date(e.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} ${e.where}: ${e.text}`);
  }
  if (!r.running && r.lastOutput && r.lastOutput.length) lines.push('Last output:', '```', ...r.lastOutput, '```');
  if (!r.running) lines.push('To start it again, on Jarvis: `sudo launchctl kickstart -k system/com.pondboys.x3-bot`.');
  return mask(lines.join('\n'));
}

module.exports = { collect, format, recentErrors, etimeMs, tail };
