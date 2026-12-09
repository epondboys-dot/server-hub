'use strict';
// Discord side of X3 admin (see x3-admin.js for the rules). Owner-only; wired from discord-bot.js.
const fs = require('node:fs');
const path = require('node:path');
const A = require('./x3-admin');

let pending = null; // { steps|undo, request, by, at }

function system(ctx) {
  return `You turn the X3 gym Discord owner's admin request into JSON steps. Only use these ops:
${A.OPS.join(', ')}.
Fields: channel (name or <#id>), name, type (text|voice|category|announcement|forum), category, topic,
target (role name, @everyone, or member name for perm.set), allow/deny/clear (lists of: ${Object.keys(A.PERMS).join(', ')}),
role, member, text (the exact message to post; keep the owner's wording, fix only spelling), message ("last" = Jarvis's latest
message there, an id, or a message link), count, nick, minutes, reason, color (#rrggbb), hoist, mentionable.
"lock" = members can read but not post. "read-only for athletes" on a channel = perm.set target @everyone deny send.
Use the real names below. Keep steps in the order they must run. If the request is unclear or asks for something
outside these ops (kicks, bans, server settings, other bots' settings), return no steps and a short question.
Channels (category > channel):
${ctx.channels.filter(c => c.type !== A.TYPE.category).map(c => `${c.parentName || '(no category)'} > ${c.name}`).join('\n')}
Categories: ${ctx.channels.filter(c => c.type === A.TYPE.category).map(c => c.name).join(', ')}
Roles: ${ctx.roles.map(r => r.name).join(', ')}`;
}
const schema = {
  type: 'object', required: ['steps', 'question'], properties: {
    question: { type: 'string' },
    steps: { type: 'array', maxItems: 20, items: { type: 'object', required: ['op'], properties: {
      op: { type: 'string', enum: A.OPS }, channel: { type: 'string' }, name: { type: 'string' }, type: { type: 'string' },
      category: { type: 'string' }, topic: { type: 'string' }, target: { type: 'string' },
      allow: { type: 'array', items: { type: 'string' } }, deny: { type: 'array', items: { type: 'string' } }, clear: { type: 'array', items: { type: 'string' } },
      role: { type: 'string' }, member: { type: 'string' }, text: { type: 'string' }, message: { type: 'string' },
      count: { type: 'integer' }, nick: { type: 'string' }, minutes: { type: 'integer' }, reason: { type: 'string' },
      color: { type: 'string' }, hoist: { type: 'boolean' }, mentionable: { type: 'boolean' } } } } }
};
async function plan(request, ctx, cfg, hint = '') {
  const content = await require('./x3-local').chat(cfg,{ model: cfg.OLLAMA_MODEL || 'qwen3:30b', stream: false, think: false, format: schema, options: { temperature: 0, num_ctx: 16384 },
      messages: [{ role: 'system', content: system(ctx) + (hint ? `\n\n${hint}` : '') }, { role: 'user', content: request }] },180000);
  return JSON.parse(content);
}

async function context(guild, ownerIds, protect) {
  const all = [...(await guild.channels.fetch()).values()].filter(Boolean);
  const byId = Object.fromEntries(all.map(c => [c.id, c]));
  const channels = all.map(c => ({ id: c.id, name: c.name, type: c.type, parentId: c.parentId, parentName: c.parentId && byId[c.parentId]?.name, raw: c }));
  const roles = [...(await guild.roles.fetch()).values()].filter(r => r.id !== guild.id)
    .map(r => ({ id: r.id, name: r.name, managed: r.managed, admin: r.permissions.has('Administrator'), position: r.position, raw: r }));
  const me = await guild.members.fetchMe();
  return { guild, channels, roles, everyone: { id: guild.id, name: 'everyone (all members)', everyone: true, raw: guild.roles.everyone }, members: [],
    me: { topRole: me.roles.highest.position }, ownerIds, protect };
}
const asMember = m => ({ id: m.id, name: m.displayName, bot: m.user.bot, kind: 'member', raw: m });
async function findMembers(guild, ops) {
  const out = new Map();
  for (const q of new Set(ops.flatMap(o => [o.member, o.target]).filter(Boolean))) {
    const id = /(\d{17,20})/.exec(q)?.[1];
    try {
      if (id) { const m = await guild.members.fetch(id); out.set(m.id, asMember(m)); continue; }
      if (/^@?everyone$/i.test(q.trim())) continue;
      for (const m of (await guild.members.search({ query: q.replace(/^@/, '').trim(), limit: 5 })).values()) out.set(m.id, asMember(m));
    } catch {}
  }
  return [...out.values()];
}

async function findMessage(client, ch, ref) {
  const link = /channels\/\d+\/(\d+)\/(\d+)/.exec(ref);
  if (link) { if (link[1] !== ch.id) throw new Error('that link is for a different channel'); return ch.messages.fetch(link[2]); }
  if (/^\d{17,20}$/.test(ref)) return ch.messages.fetch(ref);
  const mine = [...(await ch.messages.fetch({ limit: 50 })).values()].find(m => m.author.id === client.user.id);
  if (!mine) throw new Error('I have no recent message there');
  return mine;
}
const flagsOf = ow => ({ allow: ow ? ow.allow.toArray() : [], deny: ow ? ow.deny.toArray() : [] });
const restore = (before, touched) => Object.fromEntries(touched.map(f => [f, before.allow.includes(f) ? true : before.deny.includes(f) ? false : null]));
async function archiveCategory(guild) {
  const all = [...(await guild.channels.fetch()).values()].filter(Boolean);
  return all.find(c => c.type === A.TYPE.category && /^archive$/i.test(A.norm(c.name))) || guild.channels.create({ name: 'Archive', type: A.TYPE.category });
}

// Run one checked step; returns { done, undo }.
async function runStep(client, guild, s) {
  const ch = s.channel && s.channel.raw, everyone = guild.roles.everyone;
  const ow = async (target, flags, type) => { const before = flagsOf(ch.permissionOverwrites.cache.get(target)); await ch.permissionOverwrites.edit(target, flags, { type }); return { kind: 'overwrite', channelId: ch.id, targetId: target, type, flags: restore(before, Object.keys(flags)) }; };
  switch (s.op) {
    case 'channel.create': { const c = await guild.channels.create({ name: s.name, type: s.type, parent: s.category?.id, topic: s.topic || undefined }); return { done: `Created ${A.label({ name: c.name, type: c.type })}.`, undo: { kind: 'delete-channel', id: c.id, name: c.name } }; }
    case 'channel.rename': { const old = ch.name; await ch.setName(s.name); return { done: `Renamed #${old} to #${s.name}.`, undo: { kind: 'rename-channel', id: ch.id, name: old } }; }
    case 'channel.topic': { const old = ch.topic || ''; await ch.setTopic(s.topic || null); return { done: `Updated the #${ch.name} topic.`, undo: { kind: 'topic', id: ch.id, topic: old } }; }
    case 'channel.move': { const old = ch.parentId; await ch.setParent(s.category.id, { lockPermissions: false }); return { done: `Moved #${ch.name} into ${s.category.name}. Run \`x3 permissions\` to double-check it.`, undo: { kind: 'parent', id: ch.id, parentId: old } }; }
    case 'channel.lock': return { done: `Locked #${ch.name}.`, undo: await ow(everyone.id, { SendMessages: false }, 0) };
    case 'channel.unlock': return { done: `Unlocked #${ch.name}.`, undo: await ow(everyone.id, { SendMessages: null }, 0) };
    case 'channel.archive': { const old = ch.parentId, cat = await archiveCategory(guild); await ch.setParent(cat.id, { lockPermissions: false }); const u = await ow(everyone.id, { SendMessages: false }, 0); return { done: `Archived #${ch.name}.`, undo: { kind: 'multi', steps: [u, { kind: 'parent', id: ch.id, parentId: old }] } }; }
    case 'channel.delete': { const n = ch.name; await ch.delete('X3 admin (owner confirmed)'); return { done: `Deleted #${n}.` }; }
    case 'channel.sync': { await ch.lockPermissions(); return { done: `#${ch.name} now matches its category's permissions.` }; }
    case 'perm.set': {
      const flags = {}; for (const f of s.allow) flags[f] = true; for (const f of s.deny) flags[f] = false; for (const f of s.clear) flags[f] = null;
      return { done: `Updated permissions in #${ch.name} for ${s.target.name}.`, undo: await ow(s.target.id, flags, s.target.kind === 'member' ? 1 : 0) };
    }
    case 'role.create': { const r = await guild.roles.create({ name: s.name, color: s.color || undefined, hoist: s.hoist, mentionable: s.mentionable, permissions: [], reason: 'X3 admin (owner confirmed)' }); return { done: `Created role ${r.name}.`, undo: { kind: 'delete-role', id: r.id, name: r.name } }; }
    case 'role.rename': { const old = s.role.name; await s.role.raw.setName(s.name); return { done: `Renamed role ${old} to ${s.name}.`, undo: { kind: 'rename-role', id: s.role.id, name: old } }; }
    case 'role.delete': { await s.role.raw.delete('X3 admin (owner confirmed)'); return { done: `Deleted role ${s.role.name}.` }; }
    case 'role.add': case 'role.remove': { const add = s.op === 'role.add';
      const member=await guild.members.fetch({user:s.member.id,force:true});
      const role=await guild.roles.fetch(s.role.id,{force:true});
      if (!role || role.managed || role.permissions.has('Administrator') || member.user.bot) throw Error('Role or member changed. Review again.');
      if (member.roles.cache.has(s.role.id)===add) return {done:'Role already in requested state. No change.'};
      await member.roles[add ? 'add' : 'remove'](s.role.id); return { done: `${add ? 'Gave' : 'Removed'} ${s.role.name} ${add ? 'to' : 'from'} ${s.member.name}.`, undo: { kind: 'member-role', memberId: s.member.id, roleId: s.role.id, add: !add } }; }
    case 'msg.post': { const m = await ch.send({ content: s.text, allowedMentions: { parse: [] } }); return { done: `Posted in #${ch.name}.`, undo: { kind: 'delete-message', channelId: ch.id, messageId: m.id } }; }
    case 'msg.edit': { const m = await findMessage(client, ch, s.message); if (m.author.id !== client.user.id) throw new Error('I can only edit my own messages'); const old = m.content; await m.edit({ content: s.text, allowedMentions: { parse: [] } }); return { done: `Edited my message in #${ch.name}.`, undo: { kind: 'edit-message', channelId: ch.id, messageId: m.id, text: old } }; }
    case 'msg.pin': case 'msg.unpin': { const m = await findMessage(client, ch, s.message), pin = s.op === 'msg.pin'; if (m.pinned===pin) return {done:'Pin already in requested state. No change.'}; await (pin ? m.pin() : m.unpin()); return { done: `${pin ? 'Pinned' : 'Unpinned'} the message in #${ch.name}.`, undo: { kind: 'pin', channelId: ch.id, messageId: m.id, pin: !pin } }; }
    case 'msg.delete': { const m = await findMessage(client, ch, s.message); await m.delete(); return { done: `Deleted the message in #${ch.name}.` }; }
    case 'msg.clear': { const gone = await ch.bulkDelete(s.count, true); return { done: `Deleted ${gone.size} message(s) in #${ch.name}.` }; }
    case 'member.nick': { const old = s.member.raw.nickname; await s.member.raw.setNickname(s.nick || null); return { done: `Updated ${s.member.name}'s nickname.`, undo: { kind: 'nick', memberId: s.member.id, nick: old } }; }
    case 'member.timeout': { await s.member.raw.timeout(s.minutes * 60000, s.reason || 'X3 admin (owner confirmed)'); return { done: `Timed out ${s.member.name} for ${s.minutes} min.`, undo: { kind: 'untimeout', memberId: s.member.id } }; }
    case 'member.untimeout': { await s.member.raw.timeout(null); return { done: `Ended ${s.member.name}'s timeout.` }; }
  }
  throw new Error('unknown step');
}

function describeUndo(u) {
  switch (u.kind) {
    case 'multi': return u.steps.map(describeUndo).join(' Then ');
    case 'delete-channel': return `Delete the channel I created (#${u.name}).`;
    case 'rename-channel': return `Rename the channel back to #${u.name}.`;
    case 'topic': return `Put the old topic back.`;
    case 'parent': return `Move the channel back to where it was.`;
    case 'overwrite': return `Put the channel permissions back as they were.`;
    case 'delete-role': return `Delete the role I created (${u.name}).`;
    case 'rename-role': return `Rename the role back to ${u.name}.`;
    case 'member-role': return u.add ? 'Give the role back.' : 'Take the role back off.';
    case 'delete-message': return 'Delete the message I posted.';
    case 'edit-message': return 'Put my message\'s old text back.';
    case 'pin': return u.pin ? 'Pin the message again.' : 'Unpin the message.';
    case 'nick': return u.nick ? `Set the nickname back to ${u.nick}.` : 'Clear the nickname again.';
    case 'untimeout': return 'End the timeout.';
  }
  return u.kind;
}
async function runUndo(client, guild, u) {
  const ch = id => guild.channels.fetch(id), mem = id => guild.members.fetch(id);
  switch (u.kind) {
    case 'multi': for (const s of u.steps) await runUndo(client, guild, s); return;
    case 'delete-channel': return (await ch(u.id)).delete('X3 admin undo');
    case 'rename-channel': return (await ch(u.id)).setName(u.name);
    case 'topic': return (await ch(u.id)).setTopic(u.topic || null);
    case 'parent': return (await ch(u.id)).setParent(u.parentId || null, { lockPermissions: false });
    case 'overwrite': return (await ch(u.channelId)).permissionOverwrites.edit(u.targetId, u.flags, { type: u.type });
    case 'delete-role': return (await guild.roles.fetch(u.id)).delete('X3 admin undo');
    case 'rename-role': return (await guild.roles.fetch(u.id)).setName(u.name);
    case 'member-role': {
      const role=await guild.roles.fetch(u.roleId,{force:true});
      if (!role || role.managed || role.permissions.has('Administrator')) throw Error('Role changed. Review manually.');
      return (await mem(u.memberId)).roles[u.add ? 'add' : 'remove'](u.roleId);
    }
    case 'delete-message': return (await (await ch(u.channelId)).messages.fetch(u.messageId)).delete();
    case 'edit-message': return (await (await ch(u.channelId)).messages.fetch(u.messageId)).edit({ content: u.text, allowedMentions: { parse: [] } });
    case 'pin': { const m = await (await ch(u.channelId)).messages.fetch(u.messageId); return u.pin ? m.pin() : m.unpin(); }
    case 'nick': return (await mem(u.memberId)).setNickname(u.nick || null);
    case 'untimeout': return (await mem(u.memberId)).timeout(null);
  }
}

async function info(client, guild, s, ctx) {
  if (s.op === 'info.channels') {
    const cats = ctx.channels.filter(c => c.type === A.TYPE.category), lone = ctx.channels.filter(c => c.type !== A.TYPE.category && !c.parentId);
    return ['**Channels**', ...(lone.length ? [`(no category): ${lone.map(c => '#' + c.name).join(', ')}`] : []),
      ...cats.map(k => `${k.name}: ${ctx.channels.filter(c => c.parentId === k.id).map(c => '#' + c.name).join(', ') || '(empty)'}`)].join('\n');
  }
  if (s.op === 'info.roles') return `**Roles** (top first)\n${[...ctx.roles].sort((a, b) => b.position - a.position).map(r => `${r.name}${r.managed ? ' (bot)' : ''}${r.admin ? ' (admin)' : ''}`).join(', ')}`;
  if (s.op === 'info.channel') {
    const c = s.channel.raw, lines = [];
    for (const o of c.permissionOverwrites.cache.values()) {
      const who = o.id === guild.id ? 'Everyone (all members)' : guild.roles.cache.get(o.id)?.name || (await guild.members.fetch(o.id).then(m => m.displayName).catch(() => o.id));
      const al = o.allow.toArray().filter(f => Object.values(A.PERMS).includes(f)), de = o.deny.toArray().filter(f => Object.values(A.PERMS).includes(f));
      if (al.length || de.length) lines.push(`${who}: ${[al.length && 'allow ' + A.words(al), de.length && 'block ' + A.words(de)].filter(Boolean).join('; ')}`);
    }
    return `**#${c.name}**${c.parent ? ` in ${c.parent.name}` : ''}${c.permissionsLocked ? ' (synced with category)' : ''}\n${lines.join('\n') || 'No channel-specific permissions.'}`;
  }
  if (s.op === 'info.member') {
    const m = s.member.raw;
    return `**${m.displayName}** (${m.user.username})${m.user.bot ? ' · bot' : ''}\nRoles: ${m.roles.cache.filter(r => r.id !== guild.id).map(r => r.name).join(', ') || 'none'}\nJoined: ${m.joinedAt ? m.joinedAt.toDateString() : '?'}${m.communicationDisabledUntil && m.communicationDisabledUntil > new Date() ? `\nTimed out until ${m.communicationDisabledUntil.toLocaleString('en-US', { timeZone: 'America/New_York' })}` : ''}`;
  }
  if (s.op === 'info.role') {
    let list; try { list = [...(await guild.members.fetch({ time: 8000 })).values()].filter(m => m.roles.cache.has(s.role.id)); }
    catch { list = [...s.role.raw.members.values()]; }
    return `**${s.role.name}**: ${list.length} member(s)${list.length ? ': ' + list.slice(0, 40).map(m => m.displayName).join(', ') : ''}`;
  }
  return '';
}

function audit(entry) {
  try { fs.mkdirSync(path.dirname(A.AUDIT()), { recursive: true }); fs.appendFileSync(A.AUDIT(), JSON.stringify(entry) + '\n',{mode:0o600}); fs.chmodSync(A.AUDIT(),0o600); } catch (e) { console.error('x3 admin audit:', e.message); }
}
function lastUndoable() {
  let lines = []; try { lines = fs.readFileSync(A.AUDIT(), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return null; }
  const undone = new Set(lines.filter(e => e.undoOf).map(e => e.undoOf));
  return [...lines].reverse().find(e => !e.undoOf && !undone.has(e.id) && (e.undo || []).length) || null;
}
// Dec 8 (owner): Jarvis learns from confirmed admin work.
//  - The last few requests the owner confirmed (and didn't undo) are shown to the planner as examples.
//  - Routines: `admin save last as <name>`, `admin run <name> [changes]`, `admin routines`, `admin forget <name>`.
//  - training.js turns the same confirmed pairs into fine-tuning examples (kept on the Mac only).
const ROUTINES = () => path.join(path.dirname(A.AUDIT()), 'x3-admin-routines.json');
function auditLines() { try { return fs.readFileSync(A.AUDIT(), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch { return []; } }
function confirmed() {
  const lines = auditLines(), undone = new Set(lines.filter(e => e.undoOf && !e.failed).map(e => e.undoOf));
  return lines.filter(e => !e.undoOf && !e.failed && !undone.has(e.id) && Array.isArray(e.ops) && e.ops.length);
}
// Only structural operations can become reusable automatic examples. No member or message content.
function learnable(entry) {
  const raw=JSON.stringify([entry.request,entry.ops]);
  return entry.learning!=='off' && entry.ops.every(o=>['channel.lock','channel.unlock','channel.create','channel.rename','channel.move','role.create','role.rename'].includes(o.op) &&
    !o.member && !o.text && !o.topic && !o.reason) && !/\d{17,20}|@|https?:|\[masked\]/i.test(raw) && require('./training').mask(raw)===raw;
}
function examples(n = 6) {
  const list = confirmed().filter(learnable).slice(-n);
  return list.length ? 'Requests the owner confirmed before (copy this style and these choices):\n' + list.map(e => `Request: ${String(e.request).slice(0, 300)}\nSteps: ${JSON.stringify(e.ops).slice(0, 1200)}`).join('\n\n') : '';
}
function routines() { try { return JSON.parse(fs.readFileSync(ROUTINES(), 'utf8')); } catch { return {}; } }
function saveRoutines(r) { fs.mkdirSync(path.dirname(ROUTINES()), { recursive: true }); fs.writeFileSync(ROUTINES(), JSON.stringify(r, null, 1),{mode:0o600}); fs.chmodSync(ROUTINES(),0o600); }
const routineName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
function routineCommand(t) {
  let m = /^admin\s+save\s+(?:last|that)\s+as\s+(.+?)[.!]*$/i.exec(t);
  if (m) {
    const name = routineName(m[1]), last = confirmed().pop();
    if (!name) return 'Give the routine a name, e.g. `admin save last as new staff role`.';
    if (!last) return 'There\'s no confirmed admin change to save yet.';
    const r = routines(); r[name] = { request: last.request, ops: last.ops, savedAt: new Date().toISOString() }; saveRoutines(r);
    return `Saved routine **${name}** (${last.ops.length} step${last.ops.length > 1 ? 's' : ''}, from "${String(last.request).slice(0, 80)}"). Run it with \`admin run ${name}\`, or \`admin run ${name} <changes>\` to adapt it, e.g. a different name or channel.`;
  }
  if (/^admin\s+routines?[.!?]*$/i.test(t)) {
    const r = routines(), names = Object.keys(r);
    return names.length ? `**Saved admin routines**\n${names.map(n => `- \`${n}\`: ${r[n].ops.length} step(s), from "${String(r[n].request).slice(0, 80)}"`).join('\n')}` : 'No saved routines yet. After a change you like, send `admin save last as <name>`.';
  }
  m = /^admin\s+forget\s+(.+?)[.!]*$/i.exec(t);
  if (m) { const r = routines(), name = routineName(m[1]); if (!r[name]) return `No routine called ${name}.`; delete r[name]; saveRoutines(r); return `Forgot routine **${name}**.`; }
  return null;
}

const helpText = 'X3 admin: `admin <what you want>`, e.g. `admin lock #general and post "Gym closed Friday" in #announcements`, `admin give Mike the Staff role`, `admin who can post in #pt-schedule`. I show the plan; you reply `confirm` or `cancel`. `undo admin` reverses the last change. After a change you like: `admin save last as <name>`, then `admin run <name>` (or `admin run <name> <changes>`); `admin routines` lists them.';
const friendly = e => /Missing Permissions|50013/.test(e.message) ? 'Discord says I\'m missing a permission for that. In Server Settings → Roles, give my role Manage Channels, Manage Roles, Manage Messages, Manage Nicknames and Timeout Members, and drag my role above the roles I should manage.' : /Missing Access|50001/.test(e.message) ? 'I can\'t see that channel. Give my role View Channel there.' : String(e.message).slice(0, 200);

// Entry point. Returns a reply string, or null when the text isn't an admin command.
async function handle(client, guild, text, by, cfg, opts = {}) {
  const t = text.trim();
  if (/^(?:x3\s+)?admin(?:\s+help)?[.!?]*$/i.test(t)) return helpText;
  if (pending && /^(confirm|cancel)[.!]*$/i.test(t)) {
    if (pending.by!==by || pending.guildId!==guild.id) return 'That preview belongs to another owner or server.';
    const p = pending; pending = null;
    if (/^cancel/i.test(t)) return 'Cancelled. Nothing changed.';
    if (Date.now() - p.at > A.PENDING_MS || p.by !== by) return 'That plan expired. Send the admin request again.';
    const id = 'A' + Date.now().toString(36), done = [], undo = [];
    try {
      if (p.undoOf) { for (const u of [...p.undo].reverse()) { await runUndo(client, guild, u); done.push(describeUndo(u)); } }
      else for (const s of p.steps) { const r = await runStep(client, guild, s); done.push(r.done); if (r.undo) undo.push(r.undo); }
    } catch (e) {
      audit({ id, learning:cfg.X3_LEARNING, at: new Date().toISOString(), by, request: p.request, ops: p.ops, routine: p.routine, steps: (p.steps || []).map(A.describe), done, undo, undoOf: p.undoOf, failed: e.message });
      return `${done.length ? 'Done:\n' + done.map(d => '✅ ' + d).join('\n') + '\n' : ''}❌ Stopped: ${friendly(e)}${undo.length ? '\n-# `undo admin` reverses the finished steps.' : ''}`;
    }
    audit({ id, learning:cfg.X3_LEARNING, at: new Date().toISOString(), by, request: p.request, ops: p.ops, routine: p.routine, steps: (p.steps || []).map(A.describe), done, undo, undoOf: p.undoOf });
    return done.map(d => '✅ ' + d).join('\n') + (undo.length ? '\n-# `undo admin` reverses this.' : '');
  }
  if (/^undo\s+admin[.!]*$/i.test(t)) {
    pending=null;
    const last = lastUndoable();
    if (!last) return 'Nothing I can undo.';
    pending = { guildId:guild.id, undoOf: last.id, undo: last.undo, request: `undo ${last.id}`, by, at: Date.now() };
    return `**Undo plan** for "${String(last.request).slice(0, 120)}" — reply \`confirm\` within 10 minutes, or \`cancel\`:\n${[...last.undo].reverse().map((u, i) => `${i + 1}. ${describeUndo(u)}`).join('\n')}`;
  }
  const rc = routineCommand(t);
  if (rc) return rc;
  const runM = /^admin\s+run\s+([\s\S]+)$/i.exec(t);
  let routine = null, run = null;
  if (runM) {
    // Longest saved name the text starts with ("admin run closure notice for Saturday" -> closure-notice + changes).
    const words = runM[1].trim().split(/\s+/), all = routines();
    for (let k = words.length; k >= 1 && !routine; k--) { const n = routineName(words.slice(0, k).join(' ')); if (all[n]) routine = { name: n, ...all[n], changes: words.slice(k).join(' ').trim() }; }
    if (!routine) return `No routine called ${routineName(words[0])}. \`admin routines\` lists them.`;
    run = true;
  }
  const m = run ? [t, routine.changes || routine.request] : /^(?:x3\s+)?admin\s+([\s\S]+)$/i.exec(t);
  if (!m) return null;
  pending=null;
  const ctx = await context(guild, opts.ownerIds || [], opts.protect || []);
  let raw;
  // Discord turns picked channels/roles into <#id>/<@&id>; the model only knows names, so swap them back (Dec 8 fix).
  const request = m[1].replace(/<#(\d{17,20})>/g, (all, id) => { const c = ctx.channels.find(x => x.id === id); return c ? '#' + c.name : all; })
    .replace(/<@&(\d{17,20})>/g, (all, id) => { const r = ctx.roles.find(x => x.id === id); return r ? r.name : id === guild.id ? '@everyone' : all; });
  const hint = routine ? `Base the steps on the owner's saved routine "${routine.name}" (originally: "${String(routine.request).slice(0, 200)}"): ${JSON.stringify(routine.ops).slice(0, 2000)}\nApply only the changes the owner asks for now; keep everything else the same.` : cfg.X3_LEARNING==='off' ? '' : examples();
  try { raw = routine && !routine.changes ? { question: '', steps: routine.ops } : await (opts.plan || plan)(request, ctx, cfg, hint); } catch (e) { return `Couldn't plan that (${String(e.message).slice(0, 120)}). Try simpler wording.`; }
  const ops = Array.isArray(raw.steps) ? raw.steps : [];
  if (!ops.length) return raw.question ? `❓ ${raw.question}` : 'I couldn\'t turn that into admin steps. Try `admin help`.';
  ctx.members = await findMembers(guild, ops);
  const { steps, errors } = A.validate(ops, ctx);
  const reads = steps.filter(s => A.READ_ONLY.has(s.op)), writes = steps.filter(s => !A.READ_ONLY.has(s.op));
  const out = [];
  for (const s of reads) { try { out.push(await info(client, guild, s, ctx)); } catch (e) { out.push(friendly(e)); } }
  if (writes.length) { pending = { guildId:guild.id, steps: writes, ops: errors.length || reads.length || ops.length!==writes.length ? [] : ops, request: routine ? `${routine.name}${routine.changes ? ': ' + routine.changes : ''}` : request, routine: routine?.name, by, at: Date.now() }; out.push((routine ? `-# Routine **${routine.name}**\n` : '') + A.preview(writes, errors)); }
  else if (errors.length) out.push(`Couldn't do:\n${errors.join('\n')}`);
  return out.join('\n\n');
}

module.exports = { clearPending:()=>{ pending=null; }, handle, runStep, runUndo, describeUndo, schema, system, examples, learnable, confirmed, ROUTINES, _reset: () => { pending = null; }, _pending: () => pending };
