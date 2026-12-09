'use strict';
// Jarvis for X3 staff (owner, Dec 8) in their private channels (#pt-team, #front-desk), profile 'x3-staff'.
// - Answers only when addressed ("Jarvis, ..." or an @mention), so staff can still talk among themselves.
// - Read-only schedule answers (Apollo sessions + Raid-Helper PT slots) and general gym / Discord how-to Q&A.
// - Nothing medical or personal: refuses before the model sees it. No admin, no posting for anyone, training off.
// - The owner turns a channel on/off from the X3 #jarvis channel: `staff jarvis on #pt-team` / `staff jarvis off #pt-team`.
const fs = require('node:fs');

const RULE = { profile: 'x3-staff', people: [], projects: ['x3-discord-admin-ai'], knowledge: ['x3-discord-admin-ai'],
  commands: ['chat', 'help'], approve: 'owner', training: 'off' };
const PRIVATE = /\b(injur(?:y|ies|ed)|diagnos\w*|surgery|surgical|medications?|meds|prescri\w*|symptoms?|concussions?|mri|x-?rays?|medical (?:record|history|info)\w*|health (?:record|history|info)\w*|insurance|copay|payments?|credit cards?|card numbers?|bank|ssn|social security|date of birth|dob|home address|phone numbers?)\b/i;
const SCHEDULE = /\b(schedule|sessions?|pt|physical therapy|slots?|book(?:ed|ing)?|rsvp|coming|attend\w*|today|tonight|tomorrow|this week|next week|week|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|who(?:'s| is)?|open|available|declined|late)\b/i;
const ROUTINE = `Usual X3 routine (the posted schedule data below wins if it differs):
- Weekday sessions are posted by the Apollo bot in #schedule the evening before (~6:30 PM): 10:30 Combine Interview Prep, 11:30 Fuel - Lunch, 12:30 Session 2 - Speed & Field. Athletes tap in, out, or "may be late". To move a session, staff hit Edit on its post.
- PT: each day's booking post goes up in #pt-schedule (the owner has Jarvis post it; Raid-Helper /create template 24 is the manual fallback). Standard day 1:00-4:00 PM in 30-minute slots. Athletes pick ONE slot; first pick has it, later picks join that slot's waitlist and move up on a cancel. The public post shows open/taken only; names are for staff.
- #staff-chat is for all staff; #pt-team is PT only; #front-desk is reception only. Reception can post gym-wide updates in announcements.
- Nothing medical or personal ever goes in Discord.
- Channel, role and permission changes go through the owner.`;
const REFUSE = 'I keep medical and personal details out of Discord, so I can\'t help with that here. Please handle it in person or in the clinic\'s own system.';
const HELP = 'Ask me by starting with "Jarvis," or @mentioning me. Try "Jarvis, which PT slots are open tomorrow?" for posted times and the booking link. I can tell you what\'s on the schedule (today, tomorrow, this week), who\'s coming to a session, which PT slots are open or booked, and answer how-to questions about the gym routine and this Discord. I don\'t handle anything medical or personal, and I can\'t change the server; ask the owner for that.';

// Returns the question if this message is addressed to Jarvis, else null.
function addressed(text, mentioned) {
  const t = String(text || '').trim();
  const m = /^(?:hey\s+|hi\s+|ok\s+)?jarvis\b[\s,:!?-]*([\s\S]*)$/i.exec(t);
  if (m) return m[1].trim() || 'help';
  return mentioned ? (t || 'help') : null;
}

// Match only a single, unqualified availability request. A name, time limit or second
// question changes its meaning and belongs in the regular staff question path.
function ptRequest(q) {
  const match = /^(?:(?:which|what)\s+PT\s+(?:slots?|times?)\s+(?:is|are)\s+(open|available|booked|taken)|(?:what(?:'s| is)\s+(open|available|booked|taken)\s+for\s+PT)|(?:show|list)\s+(?:the\s+)?(open|available|booked|taken)\s+PT\s+(?:slots?|times?))\s+(today|tomorrow)[?!.]*$/i.exec(q.trim());
  if (!match) return null;
  return {occupied:/^(booked|taken)$/i.test(match[1] || match[2] || match[3]), tomorrow:match[4].toLowerCase()==='tomorrow'};
}

async function ptAnswer(request, client, cfg, deps = {}) {
  const sc = require('./x3-schedule');
  const now = deps.now ?? Date.now();
  const day = sc.addDays(sc.dayKey(now), request.tomorrow ? 1 : 0);
  let snapshot;
  try { snapshot = await (deps.ptDay || sc.ptDay)(client,cfg,day); }
  catch { return 'PT schedule data is unavailable. Check the original booking post.'; }
  const {posts,guildId,channelId} = snapshot;
  if (!posts.length) return day+' PT: no booking post found in the available history.';
  if (posts.length>1) return day+' PT: multiple booking posts found. Confirm the active post before offering slots.';
  const post = posts[0];
  const source = '<https://discord.com/channels/'+guildId+'/'+channelId+'/'+post.id+'>';
  if (!post.slots.length) return day+' PT: slot details unavailable. '+source;
  const times = [];
  for (const slot of post.slots) {
    const match = /^(1[0-2]|[1-9]):([0-5]\d)\s*(AM|PM)$/i.exec(slot.time);
    if (!match) return day+' PT: unclear slot time. Check the booking post. '+source;
    const hour = (+match[1]%12)+(match[3].toUpperCase()==='PM'?12:0);
    if (!request.occupied && require('./x3-pt').etMs(day,hour,+match[2])<=now) continue;
    if (Boolean(slot.who.length)===request.occupied) times.push(slot.time);
  }
  return day+' PT '+(request.occupied?'booked':'still open')+' (Eastern): '+(times.join(', ') || 'none')+'. '+source;
}

async function scheduleText(client, cfg, now = Date.now()) {
  const sc = require('./x3-schedule');
  const { posts, problems } = await sc.load(client, cfg);
  if (problems.length) throw Error('Schedule incomplete');
  const today = sc.dayKey(now);
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => sc.formatDay(posts, sc.addDays(today, i)));
  return `Posted schedule, today first (times Eastern):\n${days.join('\n')}${problems.length ? `\nNote: ${problems.join(' ')}` : ''}`;
}

// Some local models put their reasoning before a bare </think> even with think:false; never show it (Dec 8 fix).
function clean(s) {
  let o = String(s || '');
  if (o.includes('</think>')) o = o.slice(o.lastIndexOf('</think>') + 8);
  return o.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
}

async function ask(question, data, cfg) {
  const system = `You are Jarvis, the assistant for X3 Performance & Physical Therapy staff in their private Discord channel.
Reply with the answer only: no preamble, no reasoning, no restating the question. Keep every fact that answers it,
in as few words as possible: one or two short sentences, or a short list (one line per slot or session) when listing.
Example for open PT slots: "Wednesday PT (1:00-4:00): open 1:30, 2:00, 3:30. Booked: 1:00 Mike, 2:30 Ana, 3:00 Jay."  Use only the schedule data and routine below for facts about sessions, attendance and PT slots; if the data doesn't say, say so and suggest checking the post. Never invent names, times or bookings.
Never discuss anyone's medical or personal information. You cannot change the server, post for anyone, or move sessions: say who can (staff edit posts; the owner handles channels, roles and permissions).
${ROUTINE}${data ? `\n\n${data}` : ''}\nToday is ${new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' })}.`;
  const content = await require('./x3-local').chat(cfg,{ model: cfg.OLLAMA_FAST_MODEL || cfg.OLLAMA_MODEL || 'qwen3:30b', stream: false, think: false, options: { temperature: 0.2, num_ctx: 8192 },
      messages: [{ role: 'system', content: system }, { role: 'user', content: question }] },120000);
  const out = clean(content);
  return out.slice(0, 1900) || 'I\'m not sure. Try asking another way.';
}

// Entry point for a message in an x3-staff channel. Returns a reply or null (not addressed to Jarvis).
async function answer(text, mentioned, client, cfg, deps = {}) {
  const q = addressed(text, mentioned);
  if (q === null) return null;
  if (/^(help|what can you do\??)$/i.test(q)) return HELP;
  if (PRIVATE.test(q)) return REFUSE;
  const direct = ptRequest(q);
  if (direct) return ptAnswer(direct,client,cfg,deps);
  const needsSchedule=SCHEDULE.test(q);
  const data = needsSchedule ? await (deps.schedule || scheduleText)(client, cfg).catch(() => '') : '';
  if (needsSchedule && !data) return 'Schedule data is unavailable right now. Check the original posts.';
  return (deps.ask || ask)(q, data, cfg);
}

// Owner command: turn Jarvis on/off for a staff channel. Edits the registry file in place (keeps owner/mode)
// and the live registry map. Returns a reply string.
function privateChannel(channel) {
  try {
    const everyone=channel.guild.roles.everyone;
    return Boolean(everyone && channel.permissionsFor(everyone)?.has('ViewChannel')===false);
  } catch { return false; }
}
function setChannel(registry, file, id, on, ownerChannel) {
  if (!registry) return 'The channel registry isn\'t loaded, so I can\'t change channels. Check `/Users/jarvis/.jarvis-channels.json`.';
  if (id === ownerChannel) return 'That\'s your own channel; it stays as it is.';
  const current = registry.get(id);
  if (current && current.profile !== 'x3-staff') return `That channel is already set up as ${current.profile}; I won't change it from here.`;
  let json;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return 'Couldn\'t read the channels file. Nothing changed.'; }
  if (on) json.channels[id] = { ...RULE }; else delete json.channels[id];
  try { fs.writeFileSync(file, JSON.stringify(json, null, 2) + '\n'); } catch { return 'Couldn\'t save the channels file. Nothing changed.'; }
  if (on) registry.set(id, { ...RULE }); else registry.delete(id);
  return on ? `Staff Jarvis is on in <#${id}>. Staff there can ask "Jarvis, what's open for PT tomorrow?" (schedule answers and gym Q&A only; nothing medical or personal; not used for training).`
    : `Staff Jarvis is off in <#${id}>.`;
}

module.exports = { ptRequest, ptAnswer, privateChannel, clean, answer, addressed, setChannel, scheduleText, RULE, PRIVATE, SCHEDULE, HELP, REFUSE };
