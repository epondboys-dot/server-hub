'use strict';
// X3 schedule check (owner, Dec 7). Read-only: Jarvis reads Apollo's session posts in #schedule and Raid-Helper's PT
// booking posts in #pt-schedule, plus (Dec 8) the PT posts he makes himself with `pt posts` (x3-pt.js). He never posts, reacts or edits there (one RSVP system; athletes answer in one place).
// `x3 schedule` shows today and tomorrow; every night at 20:00 he tells the owner if tomorrow's posts are missing:
// Apollo sessions on weekdays only (they repeat on weekdays), the PT post every day.
const TZ = 'America/New_York';
const DEFAULTS = { schedule: '1536770588960628856', pt: '1541625572998910042', sessions: 3 };

const dayKey = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
const dayName = key => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const isWeekday = key => { const d = new Date(key + 'T12:00:00Z').getUTCDay(); return d >= 1 && d <= 5; };
const addDays = (key, n) => new Date(Date.parse(key + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const clock = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// A plain copy of a discord.js message: what the parsers need, nothing else.
function plain(m) {
  return { id: m.id, at: m.createdTimestamp, authorId: (m.author && m.author.id) || null, author: (m.author && (m.author.username || m.author.globalName)) || '', bot: !!(m.author && m.author.bot),
    embeds: (m.embeds || []).map(e => ({ title: e.title || '', description: e.description || '', footer: (e.footer && e.footer.text) || '',
      fields: (e.fields || []).map(f => ({ name: f.name || '', value: f.value || '' })) })) };
}
const allText = e => [e.title, e.description, ...e.fields.map(f => `${f.name}\n${f.value}`), e.footer].join('\n');
const firstStamp = s => { const m = /<t:(\d{9,11})(?::[a-zA-Z])?>/.exec(s || ''); return m ? +m[1] * 1000 : null; };
// "Friday, December 4, 2026" or "Fri Dec 4" (year: the one that puts the date nearest to `near`).
function textDate(s, near) {
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i.exec(s || '');
  if (!m) return null;
  const mon = MONTHS.indexOf(m[1].toLowerCase()), day = +m[2];
  const y0 = m[3] ? +m[3] : new Date(near).getUTCFullYear();
  const cands = m[3] ? [y0] : [y0 - 1, y0, y0 + 1];
  const best = cands.map(y => Date.UTC(y, mon, day, 17)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0];
  return new Date(best).toISOString().slice(0, 10);
}
// Signup names: one per line; "-" means nobody. Mentions become names when we know them.
function names(value, known = {}) {
  return String(value || '').split('\n').map(l => l.replace(/^\s*(?:\d+[.)]\s*|>{1,3}\s*|[-•]\s+)/, '').trim())
    .filter(l => l && l !== '-' && l !== '—').map(l => l.replace(/<@!?(\d+)>/g, (_, id) => known[id] || 'someone'));
}

function parseApollo(msg, known) {
  if (!/apollo/i.test(msg.author) || !msg.embeds.length) return null;
  const e = msg.embeds[0];
  const time = e.fields.find(f => /^time$/i.test(f.name.trim()));
  const start = firstStamp(time && time.value) || firstStamp(allText(e));
  const day = start ? dayKey(start) : textDate(time ? time.value : allText(e), msg.at);
  if (!day || !e.title) return null;
  const list = re => { const f = e.fields.find(x => re.test(x.name)); return f ? names(f.value, known) : []; };
  return { kind: 'session', id: msg.id, authorId: msg.authorId || null, title: e.title.trim(), day, start, attendanceUnknown: !e.fields.some(f=>/accepted|declined|tentative/i.test(f.name)), accepted: list(/accepted/i), declined: list(/declined/i), tentative: list(/tentative/i) };
}

function parsePT(msg, known) {
  if (!/raid.?helper/i.test(msg.author) || !msg.embeds.length) return null;
  const e = msg.embeds[0], text = allText(e);
  if (!/\bPT\b/.test(text)) return null;
  // Raid-Helper's "until" timestamp closes voting; it is not a session time.
  const body=text.split('\n').filter(line=>!/(?:until\s*:|web view|gcal|premium)/i.test(line)).join('\n');
  const stamp=firstStamp(body);
  const day=textDate(e.title,msg.at) || (stamp ? dayKey(stamp) : textDate(body,msg.at));
  const start=stamp && dayKey(stamp)===day ? stamp : null;
  if (!day) return null;
  // Slots: a line with a time starts a slot; the lines under it (until the next time) are the names.
  const slots = []; let cur = null;
  // Dec 8 (from `pt raw`): Raid-Helper writes emoji as :shortcodes: (":A:" before each slot, ":open2:" in the footer
  // line) and ends the embed with a "-# [Web View](…) | [Gcal](…) | … until: <t:…>" links line. Strip shortcodes and skip
  // that line, or they're read as people (an empty post looked fully booked with a waitlist).
  const clean = s => String(s || '').replace(/<a?:\w+:\d+>/g, '').replace(/:[A-Za-z0-9_~-]+:/g, '').replace(/\[[^\]]*\]\([^)]*\)/g, '').replace(/https?:\/\/\S+/g, '');
  const lines = [e.description, ...e.fields.map(f => `${f.name}\n${f.value}`)].join('\n').split('\n')
    .filter(l => !/^\s*-#/.test(l) && !/\b(?:web view|gcal|premium)\b|until:\s*<t:/i.test(l)).map(clean);
  for (const line of lines) {
    const t = /\b(\d{1,2}:\d{2}\s*[AP]M)\b/i.exec(line);
    if (t && !/tap one|=/.test(line)) { cur = { time: t[1].toUpperCase().replace(/\s+/, ' '), who: names(line.replace(t[0], '').replace(/\*\*|\(\d+\)/g, '').replace(/^\s*(?:[A-Z](?![a-z]))?\s*[).:\-—–]?\s*/, ''), known) }; slots.push(cur); }
    else if (cur) {
      // Raid-Helper strawpolls show a vote bar (custom emoji / block characters) and a percentage under each slot,
      // not names (those are in Web View). Read the percentage; only real text lines count as names (Dec 8 fix:
      // bar lines were being read as people, so an empty post looked fully booked with waitlists).
      const bare = line.replace(/<a?:\w+:\d+>/g, '').replace(/[\u2580-\u259F\u25A0-\u25FF\u2B1B\u2B1C\u2500-\u257F\u2010-\u2015\u00B7|*_`~]/g, '').trim();
      const pct = /(\d+(?:\.\d+)?)\s*%/.exec(bare);
      if (pct) { cur.pct = Math.max(cur.pct || 0, +pct[1]); continue; }
      if ((!/[a-z]/i.test(bare) && !/<@!?\d+>/.test(bare)) || /^\d+\s*votes?$/i.test(bare)) continue;
      cur.who.push(...names(bare, known));
    }
  }
  for (const s of slots) if (!s.who.length && s.pct > 0) s.who.push('booked (name in Web View)');
  return { kind: 'pt', id: msg.id, authorId: msg.authorId || null, title: (e.title || '').trim(), day, start, slots };
}

function collectPosts(scheduleMsgs, ptMsgs, known = {}) {
  const sessions = scheduleMsgs.map(m => parseApollo(m, known)).filter(Boolean);
  const pt = ptMsgs.map(m => parsePT(m, known)).filter(Boolean);
  return { sessions, pt };
}

// How many sessions a weekday should have: the distinct session titles Apollo posted lately, else the default.
function expectedSessions(sessions, day, fallback = DEFAULTS.sessions) {
  const recent = new Set(sessions.filter(s => s.day < day && s.day >= addDays(day, -10)).map(s => s.title));
  return recent.size ? [...recent] : fallback;
}

function missingFor(posts, day) {
  const out = [];
  if (isWeekday(day)) {
    const have = posts.sessions.filter(s => s.day === day), want = expectedSessions(posts.sessions, day);
    if (Array.isArray(want)) { const titles = new Set(have.map(s => s.title)); for (const t of want) if (!titles.has(t)) out.push(`Apollo: "${t}"`); }
    else if (have.length < want) out.push(`Apollo: ${have.length} of ${want} sessions posted`);
  }
  if (!posts.pt.some(p => p.day === day)) out.push('PT booking post (Raid-Helper)');
  return out;
}

function formatDay(posts, day) {
  const lines = [`**${dayName(day)}**`];
  const ss = posts.sessions.filter(s => s.day === day).sort((a, b) => (a.start || 0) - (b.start || 0));
  if (!ss.length) lines.push(isWeekday(day) ? '- No Apollo sessions posted.' : '- No sessions (weekend).');
  for (const s of ss) {
    if (s.attendanceUnknown) {lines.push('- '+s.title+': attendance unavailable');continue;}
    lines.push(`- ${s.start ? clock(s.start) + ' ' : ''}${s.title}: ✅ ${s.accepted.length} · ❌ ${s.declined.length} · ❔ ${s.tentative.length}`);
    if (s.declined.length) lines.push(`  - ❌ follow up: ${s.declined.slice(0, 15).join(', ')}`);
    if (s.tentative.length) lines.push(`  - ❔ ${s.tentative.slice(0, 15).join(', ')}`);
  }
  const matches=posts.pt.filter(x=>x.day===day);
  const p=matches[0];
  if (matches.length>1) lines.push('- PT: multiple booking posts for this day. Verify the active post before offering slots.');
  else if (!p) lines.push('- PT: no booking post yet.');
  else if (!p.slots.length) lines.push('- PT: booking post is up (open it to see who booked).');
  else {
    const open = p.slots.filter(s => !s.who.length).map(s => s.time), taken = p.slots.filter(s => s.who.length);
    lines.push(`- PT: ${taken.length} of ${p.slots.length} slots booked${open.length ? `; open: ${open.join(', ')}` : '; all booked'}`);
    for (const s of taken) lines.push(`  - ${s.time} ${s.who[0]}${s.who.length > 1 ? ` (+${s.who.length - 1} waiting)` : ''}`);
  }
  return lines.join('\n');
}

// --- Discord side ---
async function readChannel(client, id, limit = 100) {
  const ch = await client.channels.fetch(id);
  const got = await ch.messages.fetch({ limit });
  return { channel: ch, guild: ch.guild, msgs: [...got.values()] };
}
// Availability only needs occupancy. Skip Discord display-name lookups and read PT alone.
async function ptDay(client, cfg, day) {
  return ptDays(client,cfg,[day]);
}
async function ptDays(client,cfg,days) {
  const wanted = new Set(days);
  const channelId = cfg.X3_PT_CHANNEL || DEFAULTS.pt;
  const {channel, guild, msgs} = await readChannel(client, channelId);
  const posts = msgs.map(m=>parsePT(plain(m), {})).filter(p=>p && wanted.has(p.day));
  const recent = new Set(msgs.map(m=>m.id));
  const native = require('./x3-pt').posts(channelId).filter(p=>wanted.has(p.day));
  const saved = new Set(native.map(p=>p.id));
  for (const message of msgs) {
    const embed = message.embeds?.[0];
    if (!client.user || message.author?.id!==client.user.id || !embed?.footer?.text?.startsWith('Booked through Jarvis') || saved.has(message.id)) continue;
    const postedDay = textDate(embed.title,message.createdTimestamp);
    if (wanted.has(postedDay)) posts.push({id:message.id,day:postedDay,slots:[]});
  }
  for (const post of native) {
    if (!recent.has(post.id)) {
      // A saved booking may have scrolled out of history or its message may have been deleted.
      try { await channel.messages.fetch({message:post.id,force:true}); }
      catch (e) { if (e.code===10008) continue; throw e; }
    }
    posts.push(post);
  }
  return {posts, channelId, guildId:guild.id};
}
async function knownNames(guild, msgs) {
  const ids = new Set();
  for (const m of msgs) for (const e of m.embeds || []) for (const s of [e.description, ...(e.fields || []).map(f => f.value)]) for (const x of String(s || '').matchAll(/<@!?(\d+)>/g)) ids.add(x[1]);
  const known = {};
  const pending=[...ids].slice(0,60);
  // Reuse cached display names and bound parallel Discord lookups.
  async function worker() {
    while (pending.length) {
      const id=pending.shift();
      try { const mem = guild.members.cache?.get(id) || await guild.members.fetch(id); known[id] = mem.displayName; }
      catch { try { const u = await guild.client.users.fetch(id); known[id] = u.globalName || u.username; } catch {} }
    }
  }
  await Promise.all(Array.from({length:Math.min(4,pending.length)},worker));
  return known;
}
async function load(client, cfg = {}) {
  const ids = { schedule: cfg.X3_SCHEDULE_CHANNEL || DEFAULTS.schedule, pt: cfg.X3_PT_CHANNEL || DEFAULTS.pt };
  const problems = [], raw = { schedule: [], pt: [] }; let guild = null;
  for (const k of ['schedule', 'pt']) {
    try { const r = await readChannel(client, ids[k]); raw[k] = r.msgs; guild = guild || r.guild; }
    catch (e) { problems.push(`Can't read ${k === 'pt' ? '#pt-schedule' : '#schedule'} (${/Missing Access|Unknown Channel|Missing Permissions/i.test(e.message) ? 'give Jarvis\'s role View Channel and Read Message History there' : e.message.slice(0, 100)}).`); }
  }
  const known = guild ? await knownNames(guild, [...raw.schedule, ...raw.pt]) : {};
  const posts = collectPosts(raw.schedule.map(plain), raw.pt.map(plain), known);
  // Dec 8: PT posts Jarvis made himself (x3-pt.js) come from his booking store, names included.
  try { posts.pt.push(...require('./x3-pt').posts(ids.pt)); } catch (e) { problems.push(`Couldn't read Jarvis's PT bookings (${e.message.slice(0, 80)}).`); }
  return { posts, problems };
}
async function report(client, cfg, now = Date.now()) {
  const { posts, problems } = await load(client, cfg);
  const today = dayKey(now);
  return ['**X3 schedule**', ...problems, formatDay(posts, today), formatDay(posts, addDays(today, 1))].join('\n');
}
// The 20:00 check. Returns the message to send, or null when everything for tomorrow is up.
async function nightly(client, cfg, now = Date.now()) {
  const { posts, problems } = await load(client, cfg);
  const tomorrow = addDays(dayKey(now), 1), miss = missingFor(posts, tomorrow);
  if (problems.length) return `**X3 schedule check**\n${problems.join('\n')}`;
  if (!miss.length) return null;
  return `**X3: tomorrow (${dayName(tomorrow)}) is missing**\n${miss.map(m => `- ${m}`).join('\n')}\nApollo normally posts around 6:30 PM; PT posts are made by hand with Raid-Helper. \`x3 schedule\` shows what is up.`;
}

// Owner diagnostic (Dec 8): show exactly what Raid-Helper's newest PT post looks like to Jarvis, so the PT reader can be
// fixed against the real layout. Read-only; shows text only (no attachments), wrapped in a code block.
async function rawPT(client, cfg = {}) {
  const { msgs } = await readChannel(client, cfg.X3_PT_CHANNEL || DEFAULTS.pt, 30);
  const m = msgs.map(plain).find(x => /raid.?helper/i.test(x.author) && x.embeds.length);
  if (!m) return 'No Raid-Helper post found in the last 30 messages of #pt-schedule.';
  const e = m.embeds[0];
  const body = [`title: ${e.title}`, `description:\n${e.description}`, ...e.fields.map((f, i) => `field ${i + 1} name: ${f.name}\nvalue:\n${f.value}`), `footer: ${e.footer}`].join('\n---\n');
  const parsed = parsePT(m, {});
  return `Newest Raid-Helper PT post, as Jarvis reads it:\n\`\`\`\n${body.replace(/\`\`\`/g, "'''").slice(0, 1500)}\n\`\`\`\nParsed: ${parsed ? parsed.slots.map(s => `${s.time} [${s.who.join(' | ') || 'open'}]`).join(', ') : 'not recognised'}`;
}
module.exports = { ptDays, ptDay, knownNames, rawPT, load, plain, parseApollo, parsePT, collectPosts, missingFor, formatDay, expectedSessions, report, nightly, dayKey, addDays, textDate, names, DEFAULTS };
