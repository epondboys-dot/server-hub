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
    });
  }
  request.isQueued = () => state === 'queued';
  return request;
}

module.exports = { resultPoller, withTyping, learningCommand, queueUpdate };
