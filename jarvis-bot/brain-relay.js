'use strict';
// Dec 16 (owner): typing or talking in the brain works like typing in Jarvis HQ #general. The request is posted in
// HQ so there is a record, runs through the same handler as the owner's own message, and Jarvis's replies come back
// to the brain. Anything that approves, merges, pushes, builds, installs, restarts or changes the desk is held for
// Discord: the brain says which command to send there.

// Plain approval words (the same set tasks.js accepts as "go") and commands that confirm or change something.
const APPROVAL = /^(?:yes|yeah|yep|yup|go|go ahead|go for it|do it|approved?|ok go|ok do it|run it|send it|ship it|proceed|sounds good|let'?s do it|lgtm)[.! ]*$/i;
// Approvals that arrive in plain words further on are also stopped in tasks.handle (ctx.remote).
const HELD = /^\s*(?:(?:confirm|approve|accept|verify|push|commit|retry|repair|restart|reboot|checkpoint|reload|renew|resume|discard)\b|(?:test|build)\s+(?:sixes|crease)\b|install\s+pa\s+updates?\b|kill\s*switch|hard[\s-]?off|(?:pair|close) brain\b|update(?:\s+(?:jarvis|hub|everything|all|tools|desk))?[.!]*$|(?:go ahead with|go with|run|do) (?:the )?[\w-]+ plan\b|(?:pause|stop|start) (?:the )?desk\b|(?:teach|decline|pause|resume|retire) agent\b|heat resume\b|librarian\s+(?:apply|undo|delete|auto)\b|exam\s+(?!status\b)\S|tasks\s+reset\b|keep\s+(?:the\s+)?tasks?\s+archives?\b)/i;

function held(text) {
  const t = String(text || '').trim();
  if (!require('./coding-agents').starts(t) && !/^use\s+local\s+(?:repair|research)\b/i.test(t) && !APPROVAL.test(t) && !HELD.test(t) && !require('./hub-batch').parse(t)?.confirm) return null;
  return 'That needs your OK in Discord, so I didn’t run it from the brain. Send `' + t.replace(/`/g, '').slice(0, 120) + '` in HQ #general.';
}

function create({ owners = [], channel, user, handle, wait = 70000, now = Date.now } = {}) {
  let running = false;
  async function run(text, viewer, { spoken = false, signal } = {}) {
    const request = String(text || '').trim();
    if (!request || !owners.includes(viewer)) throw Error('Not an owner request');
    const hold = held(request);
    if (hold) return hold;
    if (running) return 'Still working on your last message. Its replies will also post in HQ.';
    running = true;
    let open = true;
    const replies = [];
    try {
      const hq = await channel();
      const author = await user(viewer);
      await hq.send({ content: '🧠 **From the brain' + (spoken ? ' (spoken)' : '') + ':** ' + request.slice(0, 1000), allowedMentions: { parse: [] } });
      // Everything Jarvis sends for this request still goes to HQ; while the brain is waiting it also comes back here.
      const relay = new Proxy(hq, {
        get(target, prop) {
          if (prop === 'send') return async message => {
            const sent = await target.send(message);
            const content = typeof message === 'string' ? message : message?.content;
            if (open && content) replies.push(String(content));
            return sent;
          };
          const value = Reflect.get(target, prop);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const msg = { id: 'B' + now(), brain: true, content: request, author, channel: relay, channelId: hq.id,
        guild: hq.guild, guildId: hq.guildId, attachments: new Map(), mentions: { has: () => false } };
      let timer;
      const done = Promise.resolve().then(() => handle(msg)).then(() => 'done', () => 'failed');
      const late = new Promise(resolve => {
        timer = setTimeout(() => resolve('late'), wait);
        signal?.addEventListener('abort', () => resolve('late'), { once: true });
      });
      const outcome = await Promise.race([done, late]);
      clearTimeout(timer);
      open = false;
      const text = replies.join('\n\n').replace(/^-# /gm, '').trim();
      if (outcome === 'failed' && !text) return 'That didn’t work. Check HQ for details.';
      if (outcome === 'late') return (text ? text + '\n\n' : '') + 'Still working on it. The rest will post in HQ.';
      return text || 'Done. Nothing else to report.';
    } finally {
      open = false;
      running = false;
    }
  }
  return { run, held };
}

module.exports = { create, held, APPROVAL, HELD };
