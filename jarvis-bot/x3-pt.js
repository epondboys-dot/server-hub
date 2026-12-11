'use strict';
// Jarvis's own PT booking posts (owner, Dec 8). Replaces the Raid-Helper DM wizard for the daily PT post.
//   Owner, in the X3 #jarvis channel:  `pt posts thu-fri`, `pt post wed`, `pt posts next week`, `pt post fri hourly with Dr. Andrew`
//   -> preview -> `confirm` (10 min) -> Jarvis posts one message per day in #pt-schedule with a slot picker.
// Athletes pick ONE slot. First to pick a slot has it; later picks join that slot's waitlist and move up when someone
// cancels. Picking another slot moves you; "Cancel my booking" frees it. Replies to the athlete are private (ephemeral).
// Privacy: the public post shows open / taken / waitlist counts only, never names (who sees PT is health-adjacent).
// Names are kept in ~/hub/x3-pt-bookings.json and shown only to the owner (`schedule`, brief) and staff Jarvis.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TZ = 'America/New_York';
const STORE = () => path.join(os.homedir(), 'hub', 'x3-pt-bookings.json');
const PENDING_MS = 10 * 60 * 1000;
const SELECT_ID = 'x3pt';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
let pending = null;

const dayKey = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
const addDays = (key, n) => new Date(Date.parse(key + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dow = key => new Date(key + 'T12:00:00Z').getUTCDay();
const dayName = key => new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
// Epoch ms for a wall-clock time in New York on a given day (DST-safe).
function etMs(key, h, m) {
  const [y, mo, d] = key.split('-').map(Number);
  let t = Date.UTC(y, mo - 1, d, h, m);
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, x.value]));
    t += Date.UTC(y, mo - 1, d, h, m) - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute);
  }
  return t;
}
const label = (h, m) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
function parseLabel(s) { const x = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(s); return x ? [(+x[1] % 12) + (x[3] === 'PM' ? 12 : 0), +x[2]] : null; }

// "wed", "thu-fri", "mon wed fri", "tomorrow", "today", "this week", "next week", "dec 10" -> day keys (today or later, max 7).
function parseDays(spec, today) {
  const s = String(spec || '').toLowerCase().replace(/[,]/g, ' ').trim();
  const nextOf = d => { for (let i = 0; i < 7; i++) { const k = addDays(today, i); if (dow(k) === d) return k; } return null; };
  const idx = w => DAYS.findIndex(d => w.startsWith(d));
  let out = [];
  if (/\btoday\b/.test(s)) out.push(today);
  if (/\btomorrow\b/.test(s)) out.push(addDays(today, 1));
  if (/\bnext week\b/.test(s)) { const mon = addDays(today, ((8 - dow(today)) % 7) || 7); for (let i = 0; i < 5; i++) out.push(addDays(mon, i)); }
  if (/\bthis week\b/.test(s)) { for (let i = 0; i < 7; i++) { const k = addDays(today, i); if (dow(k) === 6 && i) break; if (dow(k) >= 1 && dow(k) <= 5) out.push(k); } }
  for (const m of s.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*(?:-|to|through|thru)\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*/g)) {
    let k = nextOf(idx(m[1])); const end = idx(m[2]);
    for (let i = 0; k && i < 7; i++, k = addDays(k, 1)) { out.push(k); if (dow(k) === end) break; }
  }
  const rest = s.replace(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*(?:-|to|through|thru)\s*(sun|mon|tue|wed|thu|fri|sat)[a-z]*/g, ' ');
  for (const m of rest.matchAll(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/g)) out.push(nextOf(idx(m[1])));
  for (const m of rest.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/g)) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1]) + 1;
    let y = +today.slice(0, 4); let k = `${y}-${String(mon).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
    if (k < today) k = `${y + 1}${k.slice(4)}`;
    const date = new Date(k+'T12:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==k) return [];
    out.push(k);
  }
  return [...new Set(out.filter(k => k && k >= today))].sort().slice(0, 7);
}
// Slots: default 1:00-4:00 PM every 30 min; "hourly" -> every hour; "1-5" / "10am-1pm" changes the window.
function parseSlots(spec) {
  const s = String(spec || '').toLowerCase();
  const step = /\bhourly\b|\b60\s*min/.test(s) ? 60 : 30;
  let from = 13*60, to = 16*60;
  const w = /\b(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:-|to|–)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/.exec(s);
  if (w) {
    const minutes=(h,m,ap)=>{
      if (+h<1 || +h>12 || (m && !['00','30'].includes(m))) return NaN;
      const pm = ap ? ap==='pm' : +h<8 || +h===12;
      return ((+h%12)+(pm?12:0))*60+Number(m||0);
    };
    from=minutes(w[1],w[2],w[3]); to=minutes(w[4],w[5],w[6]);
  } else if (/\d\s*(?:am|pm)\b|\d:\d/.test(s)) return [];
  if (!(to>from) || to-from>600 || (to-from)%step || /\b(?!30\b|60\b)\d+\s*min/.test(s)) return [];
  const out = [];
  for (let t=from;t<to;t+=step) out.push(label(Math.floor(t/60),t%60));
  return out;
}
const note = spec => { const m = /\bwith\s+([^,;\r\n]{2,40})/i.exec(spec || ''); return m ? `with ${m[1].trim()}` : ''; };

function load() {
  let raw;
  try { raw = fs.readFileSync(STORE(), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return {posts:{}}; throw Error('Booking storage unavailable.'); }
  let db;
  try { db = JSON.parse(raw); } catch {}
  if (!db?.posts || typeof db.posts !== 'object' || Array.isArray(db.posts)) throw Error('Booking storage invalid. Check the backup before posting.');
  return db;
}
function save(db) {
  fs.mkdirSync(path.dirname(STORE()), {recursive:true,mode:0o700});
  const tmp=STORE()+'.'+require('node:crypto').randomUUID();
  fs.writeFileSync(tmp,JSON.stringify(db,null,1),{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(tmp,STORE());
}
const edits=new Map();
function refresh(message) {
  const job=(edits.get(message.id) || Promise.resolve()).then(async()=>{
    const latest=load().posts[message.id];
    if (latest) await message.edit(render(latest));
  }).catch(()=>console.error('PT post refresh failed. Booking records preserved.'));
  edits.set(message.id,job);
  return job.finally(()=>{ if (edits.get(message.id)===job) edits.delete(message.id); });
}

function render(post) {
  const fields = post.slots.map(s => ({ name: s.time, inline: true,
    value: !s.who.length ? '🟢 Open' : `🔴 Taken${s.who.length > 1 ? ` · ${s.who.length - 1} waiting` : ''}` }));
  const open = post.slots.filter(s => !s.who.length).length;
  const start = parseLabel(post.slots[0].time), stamp = start ? Math.floor(etMs(post.day, ...start) / 1000) : null;
  const embed = { title: `PT — ${dayName(post.day)}${post.note ? ` · ${post.note}` : ''}`, color: 0x2ecc71,
    description: `${stamp ? `<t:${stamp}:F>\n` : ''}Pick **one** slot below. First to pick a slot has it; if it's taken you go on its waitlist and move up if someone cancels. Pick again to switch, or "Cancel my booking".\n-# Times only. Nothing medical in Discord. ${open} of ${post.slots.length} open.`,
    fields, footer: { text: 'Booked through Jarvis · one slot per athlete' } };
  const options = post.slots.map((s, i) => ({ label: s.time, value: String(i), description: !s.who.length ? 'Open' : `Taken${s.who.length > 1 ? ` · ${s.who.length - 1} waiting` : ''} (join waitlist)` }));
  options.push({ label: 'Cancel my booking', value: 'cancel', description: 'Frees your slot for the next person' });
  return { embeds: [embed], components: [{ type: 1, components: [{ type: 3, custom_id: SELECT_ID, placeholder: 'Pick your PT slot', min_values: 1, max_values: 1, options }] }], allowedMentions: { parse: [] } };
}

// Book / switch / cancel. Pure on the stored post; returns the private reply.
function choose(post, user, choice, now = Date.now()) {
  const mine = post.slots.findIndex(s => s.who.some(w => w.id === user.id));
  const remove = () => { if (mine >= 0) post.slots[mine].who = post.slots[mine].who.filter(w => w.id !== user.id); };
  const started = s => { const t = parseLabel(s.time); return t && etMs(post.day, ...t) <= now; };
  if (choice === 'cancel') {
    if (mine < 0) return 'You don\'t have a booking on this day.';
    if (started(post.slots[mine])) return 'That slot has already started, so it can\'t be cancelled here. Tell the front desk.';
    const promoted = post.slots[mine].who[0]?.id === user.id && post.slots[mine].who[1];
    remove();
    return `Cancelled your ${post.slots[mine].time} booking.${promoted ? ' The next person on the waitlist has it now.' : ''}`;
  }
  if (mine >= 0 && started(post.slots[mine])) return 'Your current slot has already started. Contact the front desk to change it.';
  if (!/^(0|[1-9]\d?)$/.test(choice)) return 'Invalid slot. Pick again.';
  const i = +choice, slot = post.slots[i];
  if (!slot) return 'That slot doesn\'t exist anymore. Pick again.';
  if (started(slot)) return `${slot.time} has already started. Pick a later slot.`;
  if (mine === i) { const pos = slot.who.findIndex(w => w.id === user.id); return pos === 0 ? `You already have ${slot.time}.` : `You're already #${pos} on the ${slot.time} waitlist.`; }
  remove();
  slot.who.push({ id: user.id, name: user.name });
  const pos = slot.who.length - 1, moved = mine >= 0 ? ` (moved from ${post.slots[mine].time})` : '';
  return pos === 0 ? `✅ You're booked for **${slot.time}** on ${dayName(post.day)}${moved}.` : `${slot.time} is taken. You're **#${pos}** on its waitlist${moved}; you'll move up if someone cancels.`;
}

async function onSelect(interaction) {
  const db = load(), post = db.posts[interaction.message.id];
  const reply = content => interaction.reply({ content, flags: 64 });
  if (!post || interaction.channelId!==post.channelId) return reply('This booking post is no longer active. Pick from the newest PT post.');
  if (interaction.user.bot) return;
  const name = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
  const text = choose(post, { id: interaction.user.id, name }, interaction.values[0]);
  save(db);
  try { await reply(text); }
  catch { console.error('PT private acknowledgement failed after save.'); }
  await refresh(interaction.message);
}

// Posts for the schedule reader (names for the owner / staff only).
function posts(channelId) {
  return Object.entries(load().posts).filter(([,p])=>!channelId || p.channelId===channelId).map(([id, p]) => ({ kind: 'pt', id, authorId: 'jarvis', title: `PT — ${dayName(p.day)}`, day: p.day,
    start: (() => { const t = parseLabel(p.slots[0]?.time || ''); return t ? etMs(p.day, ...t) : null; })(),
    slots: p.slots.map(s => ({ time: s.time, who: s.who.map(w => w.name) })) }));
}

// Owner command. ctx: { client, ptChannelId, by, existing(dayKeys)->Set of days already with a PT post }
let posting = false;
async function command(text, ctx, now = Date.now()) {
  if (posting) return 'PT posting is in progress. Wait for the result before requesting another preview.';
  const confirming = Boolean(pending && /^confirm[.!]*$/i.test(text.trim()));
  if (confirming) posting=true;
  try { return await handlePostCommand(text,ctx,now); }
  finally { if (confirming) posting=false; }
}
async function handlePostCommand(text, ctx, now) {
  const t = text.trim();
  if (pending && /^(confirm|cancel)[.!]*$/i.test(t)) {
    if (pending.by!==ctx.by || pending.channelId!==ctx.ptChannelId) return 'That preview belongs to another owner or channel.';
    const p = pending; pending = null;
    if (/^cancel/i.test(t)) return 'Cancelled. Nothing posted.';
    if (Date.now() - p.at > PENDING_MS || p.by !== ctx.by) return 'That preview expired. Send the `pt posts` command again.';
    const ch = await ctx.client.channels.fetch(ctx.ptChannelId), done = [];
    const existing=ctx.existing ? await ctx.existing(p.posts.map(post=>post.day)) : new Set();
    for (const post of p.posts) {
      if (existing.has(post.day) || (!ctx.existing && Object.values(load().posts).some(x=>x.day===post.day && x.channelId===ch.id))) {
        done.push('Skipped '+dayName(post.day)+': already posted.'); continue;
      }
      if (etMs(post.day,...parseLabel(post.slots[0].time))<=now) {
        done.push('Skipped '+dayName(post.day)+': first slot has started.'); continue;
      }
      try { const m = await ch.send(render(post)); const db=load(); db.posts[m.id] = { ...post, channelId: ch.id, createdAt: new Date().toISOString() }; save(db); done.push(`✅ Posted ${dayName(post.day)} (${post.slots.length} slots).`); }
      catch (e) { done.push(`❌ ${dayName(post.day)}: ${/Missing Permissions|50013|Missing Access/.test(e.message) ? 'I can\'t post in #pt-schedule. Send `admin let the Jarvis role send messages and embed links in #pt-schedule`, confirm, then try again.' : String(e.message).slice(0, 120)}`); break; }
    }
    return done.join('\n');
  }
  const m = /^pt\s+posts?\b\s*([\s\S]*)$/i.exec(t);
  if (!m) return null;
  pending=null;
  if (!m[1].trim() || /^help$/i.test(m[1].trim())) return 'PT posts: `pt posts thu-fri`, `pt post wed`, `pt posts next week`, `pt post fri hourly with Dr. Andrew`, `pt post sat 10am-12pm`. Default slots 1:00-4:00 PM every 30 min. I show a preview; reply `confirm` to post.';
  const today = dayKey(now), days = parseDays(m[1], today);
  if (!days.length) return 'Which days? Try `pt posts thu-fri`, `pt post wed` or `pt posts next week`.';
  const slots = parseSlots(m[1]), extra = note(m[1]);
  if (!slots.length) return 'Use a valid time range such as 10am-1pm or 1:30pm-4pm (30 or 60 minute slots).';
  const have = ctx.existing ? await ctx.existing(days) : new Set();
  if (ctx.canPost===false) return 'Cannot post in #pt-schedule. Check View Channel, Send Messages and Embed Links before creating a preview.';
  const fresh = days.filter(d => !have.has(d)), skipped = days.filter(d => have.has(d));
  if (!fresh.length) return `Those days already have a PT post (${skipped.map(dayName).join(', ')}). Nothing to do.`;
  pending = { at: Date.now(), by: ctx.by, channelId:ctx.ptChannelId, posts: fresh.map(day => ({ day, note: extra, slots: slots.map(time => ({ time, who: [] })) })) };
  return `**PT posts preview** — reply \`confirm\` within 10 minutes, or \`cancel\`:\n${fresh.map(d => `- ${dayName(d)}${extra ? ` · ${extra}` : ''}: ${slots.join(', ')}`).join('\n')}${skipped.length ? `\n-# Skipping ${skipped.map(dayName).join(', ')}: already posted.` : ''}\n-# Athletes see open/taken only, never names. Names show up for you in \`schedule\` and for staff Jarvis.`;
}

module.exports = { clearPending:()=>{ pending=null; }, command, onSelect, choose, render, posts, parseDays, parseSlots, etMs, SELECT_ID, STORE, pendingAt: () => pending?.at || 0, _reset: () => { pending = null; } };
