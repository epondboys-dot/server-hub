'use strict';
// Dec 8 (owner): `reload` restarts Jarvis so edits to his settings file or channels file take effect
// (`update` only restarts when there is new code). Checks both files first, so a typo can't lock him out.
const fs = require('node:fs');
const path = require('node:path');
const rules = require('./channel-rules');

function check(home, envFile, ownerChannel) {
  let text;
  try { text = fs.readFileSync(envFile, 'utf8'); } catch { return 'Settings file not readable. Nothing restarted.'; }
  const values={};
  for (const line of text.split(/\r?\n/)) {
    const pair=/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (pair) values[pair[1]]=pair[2].replace(/^(['"])(.*)\1$/,'$2').trim();
  }
  if (!values.DISCORD_BOT_TOKEN || !values.OWNER_DISCORD_ID) return 'Settings file is missing DISCORD_BOT_TOKEN or OWNER_DISCORD_ID. Nothing restarted.';
  if (!values.OWNER_DISCORD_ID.split(',').every(id=>/^\d{17,20}$/.test(id.trim()))) return 'Invalid owner ID. Nothing restarted.';
  if (values.JARVIS_CHANNEL_ID && !/^\d{17,20}$/.test(values.JARVIS_CHANNEL_ID)) return 'Invalid home channel. Nothing restarted.';
  const file = path.join(home, '.jarvis-channels.json');
  if (fs.existsSync(file) && rules.load(file, values.JARVIS_CHANNEL_ID || ownerChannel, () => {}) === null)
    return 'Channels file is invalid (check the JSON, commas, and that it is owned by jarvis with mode 600). Nothing restarted.';
  return null;
}
// Dec 17 (owner sent "restart", Jarvis asked "Jarvis or the trading desk?", and the reply "jarvis" was routed as a desk
// command). Restart words are answered without the language model: Jarvis restarts with `reload`, the desk has its own.
function restartIntent(cmd) {
  const c = String(cmd || '').toLowerCase().replace(/[.!?]+$/, '').trim();
  if (/^(?:restart|reboot|relaunch)\s+(?:jarvis|yourself|the bot|bot|you)$|^jarvis\s+restart$/.test(c)) return 'jarvis';
  if (/^(?:restart|restart please|please restart)$/.test(c)) return 'ask';
  return null;
}
const RESTART_CHOICES = 'Which one? Restart Jarvis: send `reload`. Restart the trading desk: send `restart desk` (it asks you to confirm).';
module.exports = { check, restartIntent, RESTART_CHOICES };
