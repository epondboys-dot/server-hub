'use strict';
require('./isolate-home');
// Owner, Dec 7: `x3 schedule` and the 20:00 missing-post check. Apollo sessions repeat on weekdays; PT is checked every day.
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../x3-schedule');

const ts = iso => Math.floor(Date.parse(iso) / 1000);
const apollo = (id, title, iso, { acc = '-', dec = '-', ten = '-' } = {}) => ({ id, at: Date.parse(iso) - 18 * 3600e3, author: 'Apollo', bot: true, embeds: [{
  title, description: 'Tap ✅ in, ❌ out, or ❔ if you may be late.', footer: 'Created by BDev • Repeats on weekdays',
  fields: [{ name: 'Time', value: `<t:${ts(iso)}:F> - <t:${ts(iso) + 3600}:t> [+] [View on web](https://apollo.fyi)` },
    { name: '✅ Accepted', value: acc }, { name: '❌ Declined', value: dec }, { name: '❔ Tentative', value: ten }] }] });
const pt = (id, title, iso, description) => ({ id, at: Date.parse(iso) - 10 * 3600e3, author: 'Raid-Helper', bot: true, embeds: [{ title, description, fields: [], footer: '' }] });

test('Apollo posts: day, start, who is in, out, unsure (names from mentions)', () => {
  const m = apollo('1', 'Session 2 — Speed & Field', '2026-12-04T17:30:00Z', { acc: '<@11>\n<@12>', dec: '1. <@13>', ten: '-' });
  const p = s.parseApollo(m, { 11: 'Jay', 12: 'Marcus', 13: 'Tre' });
  assert.equal(p.day, '2026-12-04'); assert.equal(p.title, 'Session 2 — Speed & Field');
  assert.deepEqual(p.accepted, ['Jay', 'Marcus']); assert.deepEqual(p.declined, ['Tre']); assert.deepEqual(p.tentative, []);
  assert.equal(s.parseApollo({ ...m, author: 'Someone' }), null);
  // No timestamp tag: the written date still works.
  const t = apollo('2', 'Session 1', '2026-12-04T15:30:00Z'); t.embeds[0].fields[0].value = 'Friday, December 4, 2026 at 10:30 AM - 11:30 AM';
  assert.equal(s.parseApollo(t, {}).day, '2026-12-04');
});

test('missing posts: weekdays need every session title seen lately; PT every day', () => {
  const titles = ['Session 1 — Combine Interview Prep', 'Session 1.5 — Fuel', 'Session 2 — Speed & Field'];
  const sched = [], ptMsgs = [];
  for (const [d, n] of [['2026-12-03', 3], ['2026-12-04', 3], ['2026-12-07', 2]]) titles.slice(0, n).forEach((t, i) => sched.push(apollo(`${d}${i}`, t, `${d}T${15 + i}:30:00Z`)));
  ptMsgs.push(pt('p1', 'PT — Mon Dec 7 · tap ONE slot to book', '2026-12-07T18:00:00Z', '**A** 1:00 PM\n<@11>\n**B** 1:30 PM\n**C** 2:00 PM'));
  const posts = s.collectPosts(sched, ptMsgs, { 11: 'Jay' });
  assert.deepEqual(s.missingFor(posts, '2026-12-07'), ['Apollo: "Session 2 — Speed & Field"']);
  assert.deepEqual(s.missingFor(posts, '2026-12-04'), ['PT booking post (Raid-Helper)']);
  // Saturday: no sessions expected, only PT.
  assert.deepEqual(s.missingFor(posts, '2026-12-05'), ['PT booking post (Raid-Helper)']);
  // Nothing posted lately at all: fall back to three sessions.
  assert.deepEqual(s.missingFor(s.collectPosts([], [], {}), '2026-12-08'), ['Apollo: 0 of 3 sessions posted', 'PT booking post (Raid-Helper)']);

  const day = s.formatDay(posts, '2026-12-07');
  assert.match(day, /PT: 1 of 3 slots booked; open: 1:30 PM, 2:00 PM/);
  assert.match(day, /1:00 PM Jay/);
  assert.match(s.formatDay(posts, '2026-12-05'), /No sessions \(weekend\)/);
});

test('names and dates helpers', () => {
  assert.deepEqual(s.names('-'), []);
  assert.deepEqual(s.names('1. <@5>\n2) Sam\n- Lee', { 5: 'Ace' }), ['Ace', 'Sam', 'Lee']);
  assert.equal(s.textDate('PT — Tue Dec 8', Date.parse('2026-12-07T12:00:00Z')), '2026-12-08');
  assert.equal(s.textDate('PT — Fri Jan 1', Date.parse('2026-12-30T12:00:00Z')), '2027-01-01');
  assert.equal(s.dayKey(Date.parse('2026-12-08T03:00:00Z')), '2026-12-07'); // 10 PM Eastern is still the 7th
});

test('schedule display names reuse cached members and bound outstanding lookups',async()=>{
  let current=0,peak=0,calls=0;
  const members={cache:new Map([['1',{displayName:'cached'}]]),fetch:async id=>{
    calls++;peak=Math.max(peak,++current);await new Promise(r=>setImmediate(r));current--;return {displayName:id};
  }};
  const description=Array.from({length:12},(_,i)=>'<@'+(i+1)+'>').join(' ');
  const result=await require('../x3-schedule').knownNames({members},[{embeds:[{description}]}]);
  assert.equal(calls,11);assert.equal(result['1'],'cached');assert.equal(peak,4);
});
