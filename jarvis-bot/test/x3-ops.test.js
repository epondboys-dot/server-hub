'use strict';
// Owner, Dec 7: X3 morning brief, staff PT reminder, permission drift check (speaks only on change), weekly report.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const s = require('../x3-schedule');
const ops = require('../x3-ops');

const ts = iso => Math.floor(Date.parse(iso) / 1000);
const apollo = (id, title, iso, acc = '-', dec = '-') => ({ id, authorId: '900', at: Date.parse(iso) - 18 * 3600e3, author: 'Apollo', embeds: [{ title, description: '', footer: '',
  fields: [{ name: 'Time', value: `<t:${ts(iso)}:F>` }, { name: '✅ Accepted', value: acc }, { name: '❌ Declined', value: dec }, { name: '❔ Tentative', value: '-' }] }] });
const pt = (id, title, desc) => ({ id, authorId: '901', at: Date.parse('2026-12-01T00:00:00Z'), author: 'Raid-Helper', embeds: [{ title, description: desc, fields: [], footer: '' }] });

test('weekly report, brief and staff reminder', () => {
  const sched = [
    apollo('1', 'Session 2 — Speed & Field', '2026-12-01T17:30:00Z', 'Jay\nMarcus', 'Tre'),
    apollo('2', 'Session 2 — Speed & Field', '2026-12-02T17:30:00Z', 'Jay', 'Tre\nLee'),
    apollo('3', 'Session 1 — Combine Interview Prep', '2026-12-02T15:30:00Z', 'Jay\nTre\nLee'),
    apollo('4', 'Session 2 — Speed & Field', '2026-12-07T17:30:00Z', 'Sam'),   // today: not in the week
  ];
  const ptm = [pt('p1', 'PT — Tue Dec 1 · tap ONE slot to book', '**A** 1:00 PM\nJay\n**B** 1:30 PM'), pt('p2', 'PT — Mon Dec 7', '**A** 1:00 PM')];
  const posts = s.collectPosts(sched, ptm, {});
  const w = ops.weekly(posts, '2026-12-07');
  assert.match(w, /Sessions: 3 across 2 days/);
  assert.match(w, /Session 2 — Speed & Field: 2× · avg ✅ 1\.5 · ❌ 1\.5/);
  assert.match(w, /Most ❌ this week: Tre \(2\)/);
  assert.match(w, /PT: 1 days posted · 1 of 2 slots booked \(50%\)/);
  assert.ok(!/Sam/.test(w));

  assert.match(ops.brief(posts, '2026-12-07', '🟢 X3 bot running.'), /X3 morning brief[\s\S]*Session 2[\s\S]*PT: 0 of 1 slots booked[\s\S]*X3 bot running/);
  assert.equal(ops.staffReminder(posts, '2026-12-07'), null, 'no reminder when the post is up');
  assert.match(ops.staffReminder(posts, '2026-12-08'), /tomorrow's PT booking post \(Tuesday, Dec 8\) isn't up yet/);
});

test('permission drift: findings, and only speaks when they change', () => {
  const good = { guildId: 'G', roles: [{ id: 'S', name: 'Staff', managed: false, admin: false }, { id: 'A', name: 'Apollo', managed: true, admin: false }],
    channels: { schedule: { overwrites: [{ id: 'G', allow: [], deny: ['SendMessages'] }, { id: 'S', allow: ['SendMessages'], deny: [] }, { id: '900', allow: ['SendMessages', 'EmbedLinks'], deny: [] }] },
      pt: { overwrites: [{ id: 'G', allow: [], deny: ['SendMessages'] }, { id: 'S', allow: ['SendMessages'], deny: [] }, { id: '901', allow: ['SendMessages'], deny: [] }] } },
    bots: { schedule: { id: '900', name: 'Apollo' }, pt: { id: '901', name: 'Raid-Helper' } } };
  assert.deepEqual(ops.driftFindings(good), []);
  const bad = JSON.parse(JSON.stringify(good));
  bad.channels.pt.overwrites = [];                       // category move wiped the overrides
  bad.roles[1].admin = true;                             // a bot got Administrator
  const f = ops.driftFindings(bad);
  assert.ok(f.some(x => /#pt-schedule: athletes/.test(x)) && f.some(x => /#pt-schedule: the Staff role/.test(x)) && f.some(x => /Raid-Helper lost/.test(x)));
  assert.ok(f.some(x => /"Apollo" has Administrator/.test(x)));
  assert.match(ops.driftFindings({ ...good, channels: { schedule: good.channels.schedule } }).join(), /#pt-schedule: Jarvis can't read it/);

  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'x3d-')), 'drift.json');
  assert.equal(ops.driftMessage([], file), null, 'first run, all fine: quiet');
  assert.match(ops.driftMessage(f, file), /X3 permissions changed/);
  assert.equal(ops.driftMessage(f, file), null, 'same findings: quiet');
  assert.match(ops.driftMessage([], file), /all clear again/);
  assert.match(ops.report([]), /as expected/);
});
