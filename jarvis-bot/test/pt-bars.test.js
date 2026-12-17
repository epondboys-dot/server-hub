require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const s = require('../x3-schedule.js');
const mk = lines => ({ author: 'Raid-Helper', authorId: '2', id: '8', at: Date.parse('2026-12-08T16:37:00-05:00'),
  embeds: [{ title: 'PT — Wed Dec 9 · tap ONE slot to book', description: '', footer: '', fields: [{ name: 'Votes', value: lines.join('\n') }] }] });

test('an empty Raid-Helper strawpoll reads as all slots open', () => {
  const p = s.parsePT(mk(['**A** 1:00 PM', '<:rh0:1><:rh0:2><:rh0:3> 0%', '**B** 1:30 PM', '▱▱▱▱▱▱ 0%', '**C** 2:00 PM', '<:rh0:1>']), {});
  assert.equal(p.day, '2026-12-09');
  assert.deepEqual(p.slots.map(x => [x.time, x.who.length]), [['1:00 PM', 0], ['1:30 PM', 0], ['2:00 PM', 0]]);
  const day = s.formatDay({ sessions: [], pt: [p] }, '2026-12-09');
  assert.match(day, /0 of 3 slots booked; open: 1:00 PM, 1:30 PM, 2:00 PM/);
});

test('a voted slot counts as booked; names under a slot still read', () => {
  const p = s.parsePT(mk(['**A** 1:00 PM', '▰▰▰▰▰▰ 100%', '**B** 1:30 PM', 'Mike Jones', '▰▰▰ 50%', '**C** 2:00 PM', '1 Votes', '▱▱▱ 0%']), {});
  assert.deepEqual(p.slots.map(x => x.who), [['booked (name in Web View)'], ['Mike Jones'], []]);
});

test('Raid-Helper :shortcodes: and the Web View/Gcal footer line are not people (real layout from pt raw, Dec 8)', () => {
  const lines = ['1 Votes', ':A: **1:00 PM**', ':empty: :empty: :empty: 0%', ':B: **1:30 PM**', ':C: **2:00 PM**', ':D: **2:30 PM**', ':E: **3:00 PM**', ':F: **3:30 PM**',
    '-# [Web View](https://raid-helper.xyz/event/1) | [Gcal](https://www.google.com/calendar/event?action=TEMPLATE&dates=20261211T180000Z%2F20261211T180000Z&text=Strawpoll) | [Premium](https://raid-helper.xyz/premium/) | :open2: until: <t:1797012000:f>'];
  const p = s.parsePT(mk(lines), {});
  assert.equal(p.day,'2026-12-09','the Dec 11 voting cutoff must not override the Dec 9 title');
  assert.deepEqual(p.slots.map(x => [x.time, x.who]), [['1:00 PM', []], ['1:30 PM', []], ['2:00 PM', []], ['2:30 PM', []], ['3:00 PM', []], ['3:30 PM', []]]);
  assert.match(s.formatDay({ sessions: [], pt: [p] }, p.day), /0 of 6 slots booked; open: 1:00 PM, 1:30 PM/);
});
