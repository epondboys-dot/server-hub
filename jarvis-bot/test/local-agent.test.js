'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ask } = require('../local-agent');

for (const [label, hasMatch, source, confident] of [
  ['matching project evidence supports a cited local answer', true, 'README.md:1', true],
  ['empty searches and failed reads cannot support a high-confidence answer', false, 'README.md:1', false],
  ['a citation to an unseen line makes the local answer uncertain', true, 'README.md:4', false],
  ['a confident answer must cite a source', true, '', false],
]) {
  test(label, async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-research-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'README.md'), 'Previews are exported as PNG.');
    const calls = [
      { function: { name: 'search', arguments: { pattern: hasMatch ? 'Previews' : 'absent' } } },
      { function: { name: 'read_file', arguments: { path: hasMatch ? 'README.md' : 'missing.md' } } },
    ];
    let rounds = 0;
    t.mock.method(global, 'fetch', async () => {
      const message = ++rounds === 1 ? { tool_calls: calls } : { content: 'The project exports preview images in the PNG format.' + (source ? '\nSOURCE: ' + source : '') + '\nCONFIDENCE: high' };
      return { ok: true, json: async () => ({ message }) };
    });
    const result = await ask({}, { root, project: 'example', question: 'What format are previews?' });
    assert.equal(result.confident, confident);
    if (confident) assert.match(result.text, /Source: README\.md:1/);
  });
}
