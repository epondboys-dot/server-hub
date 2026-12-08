'use strict';
// b44 (owner, Dec 7): the only way Jarvis's agents reach Base44. A thin wrapper around `base44 sandbox`, pinned to the
// Bridges TEST copy. Two walls keep the live app safe:
//   1. The Base44 sign-in on Jarvis is the Jarvis account, which is invited ONLY to the TEST copy.
//   2. This wrapper reads the app id from Jarvis's settings (BRIDGES_TEST_APP_ID) and refuses --app-id from the caller.
// In a folder holding .b44-readonly (planning), only ls / read / grep run.
// Agents can't pipe into it (their tool rules allow only `b44 ...`), so `--from-file F` / `--edits-file F` read a file
// the agent wrote in its own task folder and send it as the content / edits.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const READ = ['ls', 'read', 'grep'];
const ALL = [...READ, 'edit', 'write', 'run', 'checkpoint'];

function settings(file) {
  const out = {};
  try { for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); } } catch {}
  return out;
}

// Pure: what to run, or an error. argv = what the agent typed after `b44`.
function plan(argv, { appId, cwd, readOnly }) {
  if (!/^[a-f0-9]{24}$/i.test(appId || '')) return { error: 'The Bridges TEST copy is not set up on Jarvis (BRIDGES_TEST_APP_ID missing).' };
  const [sub, ...rest] = argv;
  if (!ALL.includes(sub)) return { error: `b44 ${sub || ''}: use one of ${ALL.join(', ')}.` };
  if (readOnly && !READ.includes(sub)) return { error: `b44 ${sub}: planning is read-only (ls, read, grep).` };
  if (rest.some(a => /^--app-id\b|^-a$/i.test(a))) return { error: 'b44 always works on the Bridges TEST copy; --app-id is not allowed.' };
  const args = [], inside = f => { const p = path.resolve(cwd, f), r = path.relative(cwd, p); return !path.isAbsolute(f) && r && !r.startsWith('..') && !path.isAbsolute(r) ? p : null; };
  let stdinFile = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--from-file' || rest[i] === '--edits-file') {
      const want = rest[i] === '--from-file' ? 'write' : 'edit';
      if (sub !== want) return { error: `${rest[i]} goes with b44 ${want}.` };
      const p = inside(rest[i + 1] || '');
      if (!p) return { error: `${rest[i]} needs a file inside the task folder.` };
      stdinFile = p; i++; continue;
    }
    args.push(rest[i]);
  }
  return { args: ['sandbox', sub, '--app-id', appId, ...args], stdinFile };
}

function main() {
  const env = settings(process.env.JARVIS_ENV_FILE || path.join(os.homedir(), '.jarvis-bot.env'));
  const cwd = process.cwd();
  const p = plan(process.argv.slice(2), { appId: env.BRIDGES_TEST_APP_ID, cwd, readOnly: fs.existsSync(path.join(cwd, '.b44-readonly')) });
  if (p.error) { process.stderr.write(p.error + '\n'); process.exit(2); }
  const nodeDir = path.dirname(process.execPath);
  const npx = path.join(nodeDir, process.platform === 'win32' ? 'npx.cmd' : 'npx');
  const childEnv = { ...process.env, PATH: `${nodeDir}:/usr/bin:/bin` }; delete childEnv.BASE44_APP_ID;
  for (const k of Object.keys(childEnv)) if (/TOKEN|API_KEY|SECRET|PASSWORD/i.test(k)) delete childEnv[k]; // Base44 needs none of Jarvis's keys
  const child = spawn(npx, ['-y', `base44@${env.BASE44_CLI_VERSION || 'latest'}`, ...p.args], { env: childEnv, stdio: [p.stdinFile ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  if (p.stdinFile) fs.createReadStream(p.stdinFile).pipe(child.stdin);
  child.on('exit', code => process.exit(code == null ? 1 : code));
  child.on('error', e => { process.stderr.write(`b44: ${e.message}\n`); process.exit(1); });
}

if (require.main === module) main();
module.exports = { plan, settings, READ, ALL };
