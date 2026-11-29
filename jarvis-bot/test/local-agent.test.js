'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ask } = require('../local-agent');

for (const hasMatch of [false, true]) {
  test(hasMatch ? 'matching project evidence can support a local answer' : 'empty searches and failed reads cannot support a high-confidence answer', async t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-research-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(path.join(root, 'README.md'), 'Previews are exported as PNG.');
    const calls = [
      { function: { name: 'search', arguments: { pattern: hasMatch ? 'Previews' : 'absent' } } },
      { function: { name: 'read_file', arguments: { path: hasMatch ? 'README.md' : 'missing.md' } } },
    ];
    let rounds = 0;
    t.mock.method(global, 'fetch', async () => {
      const message = ++rounds === 1 ? { tool_calls: calls } : { content: 'The project exports preview images in the PNG format.\nCONFIDENCE: high' };
      return { ok: true, json: async () => ({ message }) };
    });
    const result = await ask({}, { root, project: 'example', question: 'What format are previews?' });
    assert.equal(result.confident, hasMatch);
  });
}
