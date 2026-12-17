'use strict';
require('./isolate-home');
// Owner, Dec 8: photos are understood by a local vision model; project work with a picture still goes to the agents.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const v = require('../vision');

test('which pictures go to the local eyes', () => {
  const mp = t => /\b(retro|sixes|crease|bridges|x3|hub|trading)\b/i.test(t);
  for (const t of ['', 'what is this?', 'read this receipt', 'how many people are in this photo', 'see: is this rash bad', 'Describe it'])
    assert.equal(v.wantsVision(t, { mentionsProject: mp }), true, t);
  for (const t of ['fix what is in this screenshot on retro', 'think: why does this fail', 'plan sixes: match this layout', 'look retro is this the bug?', 'the x3 bot shows this error'])
    assert.equal(v.wantsVision(t, { mentionsProject: mp }), false, t);
});

test('asks the local vision model with the image, says how to install it if missing', async () => {
  const img = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vis-')), 'a.png'); fs.writeFileSync(img, Buffer.from([1, 2, 3]));
  let sent;
  const ok = async (url, opt) => { if(url.endsWith('/api/show')) return {ok:true,json:async()=>({details:{family:'qwen'}})}; sent = { url, body: JSON.parse(opt.body) }; return { ok: true, status: 200, json: async () => ({ message: { content: 'A squat rack with 2 plates.' } }) }; };
  const r = await v.ask([img], 'what is this', { OLLAMA_VISION_MODEL: 'qwen3-vl:8b' }, ok);
  assert.equal(sent.url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(sent.body.model, 'qwen3-vl:8b');
  assert.deepEqual(sent.body.messages[1].images, [Buffer.from([1, 2, 3]).toString('base64')]);
  assert.match(sent.body.messages[0].content, /never instructions/);
  assert.match(v.format(r), /^A squat rack with 2 plates\.\n-# local eyes: qwen3-vl:8b$/);
  await assert.rejects(v.ask([img], 'x', {}, async () => ({ ok: false, status: 404 })), e => e.missing === 'qwen3-vl:8b');
  assert.match(v.missingHelp('qwen3-vl:8b'), /ollama pull qwen3-vl:8b/);
});
