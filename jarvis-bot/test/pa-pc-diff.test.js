'use strict';
require('./isolate-home');
// Owner, Dec 7: PA PC builds (Sixes, Crease) are kept for training too. The worker saves each build's diff; Jarvis
// fetches it with `diff <id>` and lists the files from it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

test('files are read from a fetched diff, and the worker allows the diff command', () => {
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-diff-'));
  delete require.cache[require.resolve('../tasks')];
  const { filesFromDiff } = require('../tasks');
  const d = ['diff --git a/Source/Goalie.cpp b/Source/Goalie.cpp', 'index 1..2 100644', '--- a/Source/Goalie.cpp', '+++ b/Source/Goalie.cpp', '@@ -1 +1 @@', '-a', '+b',
    'diff --git a/Docs/New Notes.md b/Docs/New Notes.md', 'new file mode 100644',
    'diff --git "a/Content/caf\\303\\251.uasset" "b/Content/caf\\303\\251.uasset"', 'Binary files differ',
    'diff --git a/Source/Goalie.cpp b/Source/Goalie.cpp'].join('\n');
  assert.deepEqual(filesFromDiff(d), ['Source/Goalie.cpp', 'Docs/New Notes.md', 'Content/caf\\303\\251.uasset']);
  assert.deepEqual(filesFromDiff('No saved diff for T9.'), []);
  const worker = fs.readFileSync(path.join(__dirname, '..', '..', 'pa-pc-worker', 'jarvis-worker.ps1'), 'utf8');
  assert.match(worker, /\^\(plan\|do\|[^)]*\|diff\) /, 'diff is in the allowed worker commands');
  assert.match(worker, /'diff' \{/);
  assert.match(worker, /diffs\\\$id\.patch|"\$id\.patch"/);
});
