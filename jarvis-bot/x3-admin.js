'use strict';
// X3 server admin (owner, Dec 8): "admin <request>" in the owner's X3 #jarvis channel, owner only.
// Flow: local model turns the request into a short list of fixed operations -> names resolved to real
// channels/roles/members -> plain-English preview -> owner says "confirm" (10 min) -> run in order, stop at
// the first failure -> audit line in ~/hub/x3-admin.jsonl with undo info ("undo admin" reverses the last batch).
// Read-only questions (list channels, who has a role, a channel's permissions) answer straight away.
// Hard limits: never grants Administrator / Manage Server / Manage Roles / Webhooks / Events, never touches
// roles that are managed by a bot or hold Administrator, no kicks or bans, no server-wide role permissions.
// Pure helpers take plain objects so they test without discord.js.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TYPE = { text: 0, voice: 2, category: 4, announcement: 5, forum: 15 };
const TYPE_NAME = Object.fromEntries(Object.entries(TYPE).map(([k, v]) => [v, k]));
// Friendly permission words -> discord.js flag names (channel-level only).
const PERMS = {
  view: 'ViewChannel', send: 'SendMessages', read_history: 'ReadMessageHistory', react: 'AddReactions',
  embed: 'EmbedLinks', attach: 'AttachFiles', threads: 'SendMessagesInThreads', create_threads: 'CreatePublicThreads',
  mention_everyone: 'MentionEveryone', commands: 'UseApplicationCommands', connect: 'Connect', speak: 'Speak',
  video: 'Stream', manage_messages: 'ManageMessages', manage_threads: 'ManageThreads', manage_channel: 'ManageChannels'
};
const NEVER = new Set(['Administrator', 'ManageGuild', 'ManageRoles', 'ManageWebhooks', 'ManageEvents', 'CreateEvents', 'BanMembers', 'KickMembers']);
const OPS = ['channel.create', 'channel.rename', 'channel.topic', 'channel.move', 'channel.lock', 'channel.unlock',
  'channel.archive', 'channel.delete', 'channel.sync', 'perm.set', 'role.create', 'role.rename', 'role.delete',
  'role.add', 'role.remove', 'msg.post', 'msg.edit', 'msg.pin', 'msg.unpin', 'msg.delete', 'msg.clear',
  'member.nick', 'member.timeout', 'member.untimeout',
  'info.channels', 'info.roles', 'info.channel', 'info.member', 'info.role'];
const READ_ONLY = new Set(OPS.filter(o => o.startsWith('info.')));
const AUDIT = () => path.join(os.homedir(), 'hub', 'x3-admin.jsonl');
const PENDING_MS = 10 * 60 * 1000;

const norm = s => String(s || '').toLowerCase().replace(/<#\d+>/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// One match or an error string. Accepts <#id>/<@&id>/raw ids, exact names (emoji and separators ignored), then a unique partial.
function pick(list, query, what) {
  const q = String(query || '').trim();
  if (!q) return `No ${what} named.`;
  const id = /(\d{17,20})/.exec(q)?.[1];
  if (id) { const hit = list.find(x => x.id === id); return hit || `No ${what} with that id.`; }
  const n = norm(q);
  if (!n) return `No ${what} named.`;
  const exact = list.filter(x => norm(x.name) === n);
  if (exact.length === 1) return exact[0];
  const part = exact.length ? exact : list.filter(x => norm(x.name).includes(n));
  if (part.length === 1) return part[0];
  return part.length ? `"${q}" matches several ${what}s: ${part.slice(0, 5).map(x => x.name).join(', ')}. Be more specific.` : `No ${what} called "${q}".`;
}
const permList = (words = []) => {
  const out = [], bad = [];
  for (const w of [].concat(words || [])) { const k = PERMS[norm(w).replace(/ /g, '_')]; k ? out.push(k) : bad.push(w); }
  return { out: [...new Set(out)], bad };
};
const words = flags => flags.map(f => Object.keys(PERMS).find(k => PERMS[k] === f) || f).join(', ');
const label = c => (c.type === TYPE.category ? 'category ' : '#') + c.name;

// Turn the model's raw ops into checked steps with resolved targets. ctx: {channels, roles, members(list
// of found members), me:{topRole}, ownerIds}. Returns {steps, errors}.
function validate(rawOps, ctx) {
  const steps = [], errors = [];
  const chans = ctx.channels, cats = ctx.channels.filter(c => c.type === TYPE.category);
  const ch = q => pick(chans, q, 'channel'), cat = q => pick(cats, q, 'category');
  const role = q => /^@?everyone$/i.test(String(q || '').trim()) ? ctx.everyone : pick(ctx.roles, q, 'role');
  const member = q => pick(ctx.members || [], q, 'member');
  const safeRole = r => typeof r === 'string' ? r : r.managed ? `Role ${r.name} belongs to a bot; I leave it alone.` : r.admin ? `Role ${r.name} has Administrator; I leave it alone.` : r.position >= (ctx.me?.topRole ?? Infinity) ? `Role ${r.name} is above my own role, so Discord won't let me change it.` : r;
  for (const [i, o] of (rawOps || []).slice(0, 20).entries()) {
    const n = i + 1, fail = m => errors.push(`${n}. ${m}`), op = o && o.op;
    if (!OPS.includes(op)) { fail(`Unknown step "${op}".`); continue; }
    const s = { op };
    const need = (k, f) => { const r = f(o[k]); if (typeof r === 'string') { fail(r); return null; } s[k] = r; return r; };
    if (['channel.rename', 'channel.topic', 'channel.move', 'channel.lock', 'channel.unlock', 'channel.archive', 'channel.delete', 'channel.sync', 'perm.set', 'msg.post', 'msg.edit', 'msg.pin', 'msg.unpin', 'msg.delete', 'msg.clear', 'info.channel'].includes(op) && !need('channel', ch)) continue;
    if (op === 'channel.create') {
      s.name = String(o.name || '').trim().slice(0, 100); s.type = TYPE[String(o.type || 'text').toLowerCase()] ?? TYPE.text;
      if (!s.name) { fail('New channel needs a name.'); continue; }
      if (o.category && s.type !== TYPE.category && !need('category', cat)) continue;
      s.topic = o.topic ? String(o.topic).slice(0, 1024) : '';
    }
    if (op === 'channel.rename' || op === 'role.rename') { s.name = String(o.name || '').trim().slice(0, 100); if (!s.name) { fail('New name missing.'); continue; } }
    if (op === 'channel.topic') s.topic = String(o.topic || '').slice(0, 1024);
    if (op === 'channel.move' && !need('category', cat)) continue;
    if (op === 'channel.delete' && ctx.protect?.includes(s.channel.id)) { fail(`I won't delete ${label(s.channel)}: it's one I use.`); continue; }
    if (op === 'perm.set') {
      const t = /^@?everyone$/i.test(String(o.target || '').trim()) ? ctx.everyone : (() => { const r = pick(ctx.roles, o.target, 'role'); return typeof r !== 'string' ? r : member(o.target); })();
      if (typeof t === 'string') { fail(t); continue; }
      if (t.managed || t.admin) { fail(`${t.name} is a bot or admin role; I leave its permissions alone.`); continue; }
      if (t.bot) { fail(`${t.name} is a bot; bot permissions stay as you set them by hand.`); continue; }
      const a = permList(o.allow), d = permList(o.deny), c = permList(o.clear);
      const bad = [...a.bad, ...d.bad, ...c.bad];
      if (bad.length) { fail(`Unknown permission: ${bad.join(', ')}. Known: ${Object.keys(PERMS).join(', ')}.`); continue; }
      if (a.out.some(f => NEVER.has(f))) { fail('That permission is off-limits.'); continue; }
      if (!a.out.length && !d.out.length && !c.out.length) { fail('No permission change given.'); continue; }
      Object.assign(s, { target: t, allow: a.out, deny: d.out, clear: c.out });
    }
    if (op === 'role.create') { s.name = String(o.name || '').trim().slice(0, 100); if (!s.name) { fail('New role needs a name.'); continue; } s.color = /^#?[0-9a-f]{6}$/i.test(o.color || '') ? '#' + o.color.replace('#', '') : null; s.hoist = o.hoist === true; s.mentionable = o.mentionable === true; }
    if (['role.rename', 'role.delete', 'role.add', 'role.remove', 'info.role'].includes(op)) { const r = op === 'info.role' ? role(o.role) : safeRole(role(o.role)); if (typeof r === 'string') { fail(r); continue; } if (r === ctx.everyone && op !== 'info.role') { fail('@everyone can\'t be changed that way.'); continue; } s.role = r; }
    if (['role.add', 'role.remove', 'member.nick', 'member.timeout', 'member.untimeout', 'info.member'].includes(op)) {
      if (!need('member', member)) continue;
      if (op !== 'info.member' && (ctx.ownerIds || []).includes(s.member.id)) { fail('That\'s you; I don\'t change the owner\'s account.'); continue; }
      if (op !== 'info.member' && s.member.bot) { fail(`${s.member.name} is a bot; I leave bots alone.`); continue; }
    }
    if (op === 'member.nick') s.nick = String(o.nick || '').trim().slice(0, 32);
    if (op === 'member.timeout') { s.minutes = Math.min(Math.max(parseInt(o.minutes, 10) || 10, 1), 40320); s.reason = String(o.reason || '').slice(0, 300); }
    if (op === 'msg.post' || op === 'msg.edit') { s.text = String(o.text || '').trim(); if (!s.text || s.text.length > 2000) { fail('Message text is missing or longer than 2000 characters.'); continue; } }
    if (['msg.edit', 'msg.pin', 'msg.unpin', 'msg.delete'].includes(op)) s.message = String(o.message || 'last').trim();
    if (op === 'msg.edit' && !/^(last|\d{17,20}|https:\/\/\S+)$/i.test(s.message)) s.message = 'last';
    if (op === 'msg.clear') { s.count = Math.min(Math.max(parseInt(o.count, 10) || 0, 1), 50); }
    steps.push(s);
  }
  return { steps, errors };
}

const fmtMsg = m => /^last$/i.test(m) ? 'my latest message' : /^\d+$/.test(m) ? `message ${m}` : 'the linked message';
function describe(s) {
  const c = s.channel && label(s.channel);
  switch (s.op) {
    case 'channel.create': return `Create ${TYPE_NAME[s.type]} ${s.type === TYPE.category ? 'category' : 'channel'} **${s.name}**${s.category ? ` in ${s.category.name}` : ''}${s.topic ? ` (topic: "${s.topic}")` : ''}.`;
    case 'channel.rename': return `Rename ${c} to **${s.name}**.`;
    case 'channel.topic': return s.topic ? `Set ${c} topic to "${s.topic}".` : `Clear ${c} topic.`;
    case 'channel.move': return `Move ${c} into ${s.category.name}, keeping its own permissions.`;
    case 'channel.lock': return `Lock ${c}: @everyone can read but not post.`;
    case 'channel.unlock': return `Unlock ${c}: remove the @everyone posting block.`;
    case 'channel.archive': return `Archive ${c}: move it to an "Archive" category and make it read-only for @everyone.`;
    case 'channel.delete': return `⚠️ Delete ${c} and everything in it. This can't be undone.`;
    case 'channel.sync': return `Reset ${c} permissions to match its category.`;
    case 'perm.set': return `In ${c}, for ${s.target.everyone ? 'everyone (all members)' : s.target.name}: ${[s.allow.length && `allow ${words(s.allow)}`, s.deny.length && `block ${words(s.deny)}`, s.clear.length && `reset ${words(s.clear)}`].filter(Boolean).join('; ')}.`;
    case 'role.create': return `Create role **${s.name}**${s.color ? ` (${s.color})` : ''}${s.hoist ? ', shown separately' : ''}${s.mentionable ? ', mentionable' : ''}, with no server-wide permissions.`;
    case 'role.rename': return `Rename role ${s.role.name} to **${s.name}**.`;
    case 'role.delete': return `⚠️ Delete role ${s.role.name}. This can't be undone.`;
    case 'role.add': return `Give ${s.member.name} the ${s.role.name} role.`;
    case 'role.remove': return `Take the ${s.role.name} role from ${s.member.name}.`;
    case 'msg.post': return `Post in ${c}:\n> ${s.text.replace(/\n/g, '\n> ')}`;
    case 'msg.edit': return `Edit ${fmtMsg(s.message)} in ${c} to:\n> ${s.text.replace(/\n/g, '\n> ')}`;
    case 'msg.pin': return `Pin ${fmtMsg(s.message)} in ${c}.`;
    case 'msg.unpin': return `Unpin ${fmtMsg(s.message)} in ${c}.`;
    case 'msg.delete': return `⚠️ Delete ${fmtMsg(s.message)} in ${c}.`;
    case 'msg.clear': return `⚠️ Delete the last ${s.count} messages in ${c} (Discord only allows this for messages under 14 days old).`;
    case 'member.nick': return s.nick ? `Set ${s.member.name}'s nickname to **${s.nick}**.` : `Clear ${s.member.name}'s nickname.`;
    case 'member.timeout': return `Time out ${s.member.name} for ${s.minutes} min${s.reason ? ` ("${s.reason}")` : ''}.`;
    case 'member.untimeout': return `End ${s.member.name}'s timeout.`;
    default: return s.op;
  }
}
const UNDOABLE = new Set(['channel.create', 'channel.rename', 'channel.topic', 'channel.move', 'channel.lock', 'channel.unlock', 'channel.archive', 'perm.set', 'role.create', 'role.rename', 'role.add', 'role.remove', 'msg.post', 'msg.edit', 'msg.pin', 'msg.unpin', 'member.nick', 'member.timeout']);
function preview(steps, errors, undo = false) {
  const lines = steps.map((s, i) => `${i + 1}. ${describe(s)}`);
  const head = undo ? '**Undo plan** — reply `confirm` within 10 minutes, or `cancel`:' : '**X3 admin plan** — reply `confirm` within 10 minutes, or `cancel`:';
  const noUndo = steps.some(s => !UNDOABLE.has(s.op)) ? '\n-# Steps marked ⚠️ can\'t be undone with `undo admin`.' : '';
  return [head, ...lines, errors.length ? `\nSkipped:\n${errors.join('\n')}` : '', noUndo].filter(Boolean).join('\n');
}

module.exports = { TYPE, PERMS, NEVER, OPS, READ_ONLY, UNDOABLE, PENDING_MS, AUDIT, norm, pick, permList, validate, describe, preview, words, label };
