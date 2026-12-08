'use strict';
// X3 owner helpers (owner, Dec 7). Reports go to the owner's X3 #jarvis channel. Everything reads only, except the
// staff PT reminder, which the owner asked for: one short message in #staff-chat when tomorrow's PT post is missing.
//   morning brief   07:00  today's sessions (in / out / unsure, who to follow up), PT bookings, X3 bot health
//   staff reminder  17:00  #staff-chat, only if tomorrow's PT booking post isn't up
//   drift check     21:00  #schedule / #pt-schedule still read-only for athletes, Staff and the bots can post, no bot
//                          has Administrator. Says something only when the findings change (and when they clear).
//   weekly report   Sun 18:00  sessions run, average in/out, PT slots booked vs open, most declines
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const s = require('./x3-schedule');

const STAFF_CHAT = '1536770675962810539';
const DRIFT_FILE = path.join(os.homedir(), 'hub', 'x3-drift.json');

function brief(posts, today, health = '') {
  return ['**X3 morning brief**', s.formatDay(posts, today), health].filter(Boolean).join('\n');
}

function staffReminder(posts, tomorrow) {
  if (posts.pt.some(p => p.day === tomorrow)) return null;
  const name = new Date(tomorrow + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `Reminder: tomorrow's PT booking post (${name}) isn't up yet. The owner can have Jarvis post it (\`pt post <day>\` in the X3 #jarvis channel), or in <#1541625572998910042> use \`/create\` with Raid-Helper → template 24 and check the "Selected:" time before Finish. (Routine pinned above.)`;
}

// Last 7 days ending `today` (inclusive of yesterday, not today: today's sessions haven't finished).
function weekly(posts, today) {
  const from = s.addDays(today, -7), inWeek = d => d >= from && d < today;
  const ss = posts.sessions.filter(x => inWeek(x.day));
  const lines = [`**X3 weekly report** (${from} to ${s.addDays(today, -1)})`];
  if (!ss.length) lines.push('- No Apollo sessions found this week.');
  else {
    const byTitle = Object.create(null);
    for (const x of ss) (byTitle[x.title] = byTitle[x.title] || []).push(x);
    lines.push(`- Sessions: ${ss.length} across ${new Set(ss.map(x => x.day)).size} days`);
    for (const [t, list] of Object.entries(byTitle)) {
      const known=list.filter(x=>!x.attendanceUnknown);
      const avg = k => known.length ? (known.reduce((a, x) => a + x[k].length, 0) / known.length).toFixed(1) : 'unknown';
      lines.push(`  - ${t}: ${list.length}× · avg ✅ ${avg('accepted')} · ❌ ${avg('declined')} · ❔ ${avg('tentative')}`);
    }
    const dec = {};
    for (const x of ss) for (const n of x.declined) dec[n] = (dec[n] || 0) + 1;
    const top = Object.entries(dec).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (top.length) lines.push(`- Most ❌ this week: ${top.map(([n, k]) => `${n} (${k})`).join(', ')}`);
  }
  const pts = posts.pt.filter(p => inWeek(p.day));
  if (!pts.length) lines.push('- PT: no booking posts found this week.');
  else {
    const slots = pts.reduce((a, p) => a + p.slots.length, 0), booked = pts.reduce((a, p) => a + p.slots.filter(x => x.who.length).length, 0);
    lines.push(slots ? `- PT: ${pts.length} days posted · ${booked} of ${slots} slots booked (${Math.round(100 * booked / slots)}%)` : `- PT: ${pts.length} days posted`);
  }
  return lines.join('\n');
}

// Pure: findings from a snapshot of EFFECTIVE permissions (Dec 7: checking only the bot's own override was a false
// alarm; Discord usually grants a bot through its managed role, and Apollo was posting fine).
// snap = { roles:[{name,managed,admin}], channels:{ schedule|pt: { everyoneCanPost, staffCanPost (null: no Staff role),
//          bot: { name, canPost } | null } } }
function driftFindings(snap) {
  const out = [];
  for (const [k, label] of [['schedule', '#schedule'], ['pt', '#pt-schedule']]) {
    const ch = snap.channels[k];
    if (!ch) { out.push(`${label}: Jarvis can't read it.`); continue; }
    if (ch.everyoneCanPost) out.push(`${label}: athletes (@everyone) can post there now.`);
    if (ch.staffCanPost === false) out.push(`${label}: the Staff role can't post there.`);
    if (ch.bot && ch.bot.canPost === false) out.push(`${label}: ${ch.bot.name} can't post there (needs View Channel, Send Messages and Embed Links).`);
  }
  for (const r of snap.roles.filter(r => r.managed && r.admin)) out.push(`Bot role "${r.name}" has Administrator (rule: no bot holds Administrator).`);
  return out;
}

const POST = ['ViewChannel', 'SendMessages'], BOT_POST = ['ViewChannel', 'SendMessages', 'EmbedLinks'];
async function snapshot(client, cfg, posts) {
  const ids = { schedule: cfg.X3_SCHEDULE_CHANNEL || s.DEFAULTS.schedule, pt: cfg.X3_PT_CHANNEL || s.DEFAULTS.pt };
  const snap = { roles: [], channels: {} };
  const author = list => list.find(x => x.authorId);
  const bots = { schedule: author(posts.sessions) && { id: author(posts.sessions).authorId, name: 'Apollo' }, pt: author(posts.pt) && { id: author(posts.pt).authorId, name: 'Raid-Helper' } };
  for (const k of ['schedule', 'pt']) {
    try {
      const ch = await client.channels.fetch(ids[k]), g = ch.guild;
      if (!snap.roles.length) snap.roles = [...(await g.roles.fetch()).values()].map(r => ({ name: r.name, managed: r.managed, admin: r.permissions.has('Administrator') }));
      const staff = g.roles.cache.find(r => /^staff$/i.test(r.name));
      let bot = null;
      if (bots[k]) { try { const m = await g.members.fetch(bots[k].id); bot = { name: bots[k].name, canPost: ch.permissionsFor(m).has(BOT_POST) }; } catch { bot = null; } }
      snap.channels[k] = { everyoneCanPost: ch.permissionsFor(g.roles.everyone).has(POST), staffCanPost: staff ? ch.permissionsFor(staff).has(POST) : null, bot };
    } catch {}
  }
  return snap;
}

// Only speak when the findings change: new problems, or all clear after problems.
function driftMessage(findings, file = DRIFT_FILE) {
  let last = []; try { last = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const same = JSON.stringify([...findings].sort()) === JSON.stringify([...last].sort());
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(findings)); } catch {}
  if (same) return null;
  if (!findings.length) return '**X3 permissions**: all clear again (#schedule and #pt-schedule are back to the expected settings).';
  return `**X3 permissions changed**\n${findings.map(f => `- ${f}`).join('\n')}\nA channel moved between categories can wipe its overrides; recheck it in Discord's channel settings → Permissions.`;
}

function report(findings) {
  return findings.length ? `**X3 permissions**\n${findings.map(f => `- ${f}`).join('\n')}` : '**X3 permissions**: as expected (athletes read-only, Staff and the bots can post, no bot has Administrator).';
}

module.exports = { brief, staffReminder, weekly, driftFindings, snapshot, driftMessage, report, STAFF_CHAT, DRIFT_FILE };
