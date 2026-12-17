'use strict';
require('./isolate-home');
// Owner, Dec 7: phrases, projects and commands will be mixed and the list keeps growing. The router sees the taught
// phrases most like the new message, not just the 40 newest.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('the router is shown the taught phrases most like the message, plus the newest', () => {
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-phr-'));
  delete require.cache[require.resolve('../tasks')];
  const { phrasesFor } = require('../tasks');
  const old = [{ text: "how's the battery", route: { intent: 'action', action: 'ups', project: null } },
    { text: 'back up crease', route: { intent: 'action', action: 'checkpoint', project: 'crease' } }];
  const filler = Array.from({ length: 80 }, (_, i) => ({ text: `filler phrase number ${i}`, route: { intent: 'chat', action: null, project: null } }));
  const list = [...old, ...filler];

  const few = list.slice(0, 5);
  assert.deepEqual(phrasesFor('anything', few), few); // short lists are shown whole

  const got = phrasesFor('is the battery ok', list);
  assert.equal(got.length, 40);
  assert.ok(got.includes(old[0]), 'old battery phrase is kept because it matches');
  assert.ok(!got.includes(old[1]));
  for (const p of list.slice(-10)) assert.ok(got.includes(p), 'newest ten always shown');
  assert.deepEqual(got, [...got].sort((a, b) => list.indexOf(a) - list.indexOf(b)), 'taught order kept');

  // a project name matches the phrase's route project as well as its words
  assert.ok(phrasesFor('save crease now', list).includes(old[1]));
  // "how's" alone matches nothing useful (stop word), so the battery phrase is not pulled in by it
  assert.ok(!phrasesFor("how's sixes", list).includes(old[0]));
});
