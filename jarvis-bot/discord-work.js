'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function queueUpdate(dir, modes) {
  const queue = path.join(dir, 'queue');
  fs.mkdirSync(queue, { recursive: true });
  const name = randomUUID(), staging = path.join(dir, name + '.tmp');
  try {
    fs.writeFileSync(staging, modes.join(' '), { flag: 'wx', mode: 0o600 });
    fs.renameSync(staging, path.join(queue, name));
  } finally { fs.rmSync(staging, { force: true }); }
}

// An unreadable queue or a progress marker (including an unfamiliar phase) blocks installs.
function updaterIdle(dir,resultFile) {
  for(const [file,probe] of [
    [path.join(dir,'queue'),p=>fs.readdirSync(p).length],
    [path.join(path.dirname(resultFile),'update-progress.txt'),p=>fs.statSync(p)]
  ]){
    try{if(probe(file))return false;}
    catch(e){if(e.code!=='ENOENT')return false;}
  }
  return true;
}
function updateStatus(dir, resultFile, now = Date.now()) {
  const lines = [];
  try {
    const count = fs.readdirSync(path.join(dir, 'queue'), { withFileTypes: true }).filter(f => f.isFile()).length;
    if (count) lines.push(`Queued requests: ${count}.`);
  } catch (e) { if (e.code !== 'ENOENT') lines.push('Could not read the update queue.'); }
  function read(file) {
    try { return fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
  }
  try {
    const progress = read(path.join(path.dirname(resultFile), 'update-progress.txt'));
    const result = read(resultFile);
    const id = text => /^id (\d+)\r?$/m.exec(text)?.[1];
    const step = /^step (hub|tests|tools|desk|repair|recovery)\r?$/m.exec(progress)?.[1];
    const start = /^started (\d+)\r?$/m.exec(progress)?.[1];
    if (id(progress) && id(progress) !== id(result) && step && start) {
      const minutes = Math.max(0, Math.floor((now / 1000 - Number(start)) / 60));
      lines.push(`Latest unfinished update: last reported step **${step}**. Run started ${minutes} min ago.`);
      if (minutes >= 45) lines.push('The run has reached the 45-minute watchdog limit without a recorded result.');
    }
    const body = result.split(/\r?\n/).filter(l => l && !/^(id|ok) /.test(l)).join('\n');
    lines.push(body ? `Last recorded result:\n${body}` : 'No update result has been recorded yet.');
  } catch { lines.push('Could not read the updater status files.'); }
  return lines.join('\n');
}

// Only acknowledge an updater result after the Discord send resolves. A failed send is retried by the next poll.
function resultPoller(resultFile, seenFile, post) {
  let delivered, saved, posting = false;
  return async function poll() {
    if (posting) return;
    posting = true;
    try {
      let text;
      try { text = fs.readFileSync(resultFile, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
      const id = /^id (\d+)\r?$/m.exec(text)?.[1];
      if (!id) return;
      if (saved === undefined) {
        try { saved = fs.readFileSync(seenFile, 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; saved = ''; }
        delivered = saved;
      }
      if (id === saved) return;
      const firstDelivery = delivered !== id;
      const body = text.split(/\r?\n/).filter(l => l && !/^(id|ok) /.test(l)).join('\n');
      if (firstDelivery) {
        await post(/^ok 1\r?$/m.test(text), body);
        delivered = id;
      }
      try {
        fs.mkdirSync(path.dirname(seenFile), { recursive: true });
        fs.writeFileSync(seenFile + '.tmp', id);
        fs.renameSync(seenFile + '.tmp', seenFile);
        saved = id;
      } catch (e) { console.error('update receipt:', e.message); }
      if (firstDelivery) return body;
    } finally { posting = false; }
  };
}

async function withTyping(channel, work) {
  const type = () => Promise.resolve().then(() => channel.sendTyping()).catch(() => {});
  void type();
  const timer = setInterval(type, 8000);
  try { return await work(); } finally { clearInterval(timer); }
}

function learningCommand(exclusive, learn) {
  let state = 'idle';
  async function request(channel, reply) {
    if (state !== 'idle') return reply('A learning request is already running or queued.');
    state = 'queued';
    return exclusive('a knowledge refresh', reply, async () => {
      state = 'running';
      try {
        await withTyping(channel, async () => {
          await reply('Checking for new material in the projects, tasks and briefings.');
          const r = await learn({ log: () => {} });
          if (r.busy) return reply('A learning run is already in progress. Your last completed knowledge index is available.');
          return reply(`Done: ${r.projects} projects, ${r.passages} passages (${r.embedded} new). Skill cards refreshed where the material changed.`);
        });
      } finally { state = 'idle'; }
    },()=>{state='idle';});
  }
  request.isQueued = () => state === 'queued';
  return request;
}

module.exports = { resultPoller, withTyping, learningCommand, queueUpdate, updateStatus, updaterIdle };
