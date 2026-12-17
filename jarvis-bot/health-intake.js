'use strict';
// Health readings pushed TO Jarvis by a PC that doesn't accept connections (owner, Dec 16: "route the Florida PC into
// the health checks"). The FL PC runs fl-pc/jarvis-health-push.ps1 every 10 minutes and pipes one `@@health {json}`
// line over SSH with its own key, whose authorized_keys entry forces this script:
//   restrict,from="100.64.0.0/10,fd7a:115c:a1e0::/48",command="<node> /opt/jarvis-bot/health-intake.js fl-pc" ssh-ed25519 …
// That key can do nothing else: no shell, no forwarding, one machine name fixed by the key, input capped at 64 KB.
// Readings are numbers and short names only; anything else is dropped.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const MACHINES = { 'fl-pc': 'FL PC' };
const DIR = path.join(os.homedir(), 'hub', 'health-push');

const num = v => (Number.isFinite(+v) && v !== null && v !== '' ? Math.round(+v * 10) / 10 : undefined);
const str = (v, n = 60) => (typeof v === 'string' ? v.replace(/[^\w .:()/+#-]/g, '').slice(0, n) : undefined);
// Keep only the fields health.js reads, in the shapes it expects.
function clean(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const out = {};
  if (j.gpu && typeof j.gpu === 'object') out.gpu = { name: str(j.gpu.name) || 'GPU', temp: num(j.gpu.temp), util: num(j.gpu.util), memUsed: num(j.gpu.memUsed), memTotal: num(j.gpu.memTotal) };
  if (Array.isArray(j.board)) out.board = j.board.map(num).filter(v => v !== undefined).slice(0, 8);
  if (Array.isArray(j.disks)) out.disks = j.disks.slice(0, 12).map(d => ({ name: str(d?.name) || 'disk', health: str(d?.health, 20), temp: num(d?.temp) ?? null, wear: num(d?.wear) ?? null }));
  if (Array.isArray(j.volumes)) out.volumes = j.volumes.slice(0, 12).filter(v => /^[A-Z]:$/.test(v?.drive) && num(v.sizeGB) >= 1).map(v => ({ drive: v.drive, freeGB: num(v.freeGB), sizeGB: num(v.sizeGB) }));
  for (const k of ['memFreeGB', 'memTotalGB', 'uptimeHours', 'cpuLoad']) if (num(j[k]) !== undefined) out[k] = num(j[k]);
  if (typeof j.rebootPending === 'boolean') out.rebootPending = j.rebootPending;
  return out;
}
function accept(machine, text, { dir = DIR, now = Date.now() } = {}) {
  if (!Object.hasOwn(MACHINES, machine)) return 'unknown machine';
  const m = /@@health (\{.*\})/.exec(String(text).slice(0, 65536));
  let j = null;
  try { j = clean(JSON.parse(m?.[1] || 'null')); } catch {}
  // Dec 17: every 6 hours the push also carries read-only update readings (software updates scout).
  const updates = require('./software-updates').parseWindowsLine(text);
  if (!j && !updates) return 'no reading';
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (updates) {
    const uf = path.join(dir, machine + '-updates.json'), ut = uf + '.' + process.pid + '.tmp';
    fs.writeFileSync(ut, JSON.stringify({ at: now, machine, updates }), { mode: 0o600 });
    fs.renameSync(ut, uf);
  }
  if (!j) return 'ok (updates)';
  const file = path.join(dir, machine + '.json'), tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ at: now, machine, health: j }), { mode: 0o600 });
  fs.renameSync(tmp, file);
  return 'ok';
}
function latestUpdates(machine, { dir = DIR } = {}) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, machine + '-updates.json'), 'utf8')); } catch { return null; }
}
function latest(machine, { dir = DIR } = {}) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, machine + '.json'), 'utf8')); } catch { return null; }
}

if (require.main === module) {
  const chunks = [];
  let size = 0;
  process.stdin.on('data', c => { size += c.length; if (size <= 65536) chunks.push(c); });
  process.stdin.on('end', () => { console.log(accept(process.argv[2], Buffer.concat(chunks).toString('utf8'))); });
  setTimeout(() => { console.log('timed out'); process.exit(1); }, 20000).unref();
}
module.exports = { accept, latest, latestUpdates, clean, MACHINES };
