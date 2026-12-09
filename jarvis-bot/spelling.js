'use strict';
// Spelling and grammar (owner, Dec 8: "typo needs to work like a full grammar and spell check … in the learning").
// The router returns the owner's message with only spelling/grammar fixed ("corrected"). When that really is a fix
// (not a reworded request), Jarvis shows "Reading that as: …" so the owner can say "no, I meant …", and the pair is
// kept as a training example so the local model learns how the owner types. Bridges is never kept.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { distance } = require('./typos');

const FILE = path.join(os.homedir(), 'hub', 'training', 'spelling.jsonl');
let mask = s => s; try { mask = require('./training').mask; } catch {}
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// The corrected text worth showing, or null: unchanged, too different (a rewording, not a fix), or empty.
function check(typed, corrected) {
  const a = norm(typed), b = norm(corrected);
  if (!a || !b || a === b || a.length > 400) return null;
  const ratio = distance(a, b) / Math.max(a.length, b.length);
  const words = s => s.split(' ').length, wa = words(a), wb = words(b);
  if (ratio > 0.35 || wb < wa * 0.6 || wb > wa * 1.6 + 1) return null;
  return String(corrected).trim().slice(0, 300);
}

function eligible(typed,corrected) {
  return typeof typed==='string' && typeof corrected==='string' &&
    !/bridges|\b(?:btb|brilliance)\b|(?:^|[^a-z0-9])x3(?:[^a-z0-9]|$)|\[masked\]/i.test(typed+' '+corrected) &&
    mask(typed)===typed && mask(corrected)===corrected;
}
function record(typed, corrected, source = 'router', file = FILE) {
  if (!eligible(typed,corrected)) return false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), typed: String(typed).slice(0, 400), corrected: String(corrected).slice(0, 400), source }) + '\n', { mode: 0o600 });
    return true;
  } catch { return false; }
}

function load(file = FILE) {
  const out = new Map();
  try { for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) { try { const e = JSON.parse(l); if (eligible(e.typed,e.corrected)) out.set(norm(e.typed), e); } catch {} } } catch {}
  return [...out.values()];
}

const line = fixed => `-# Reading that as: "${fixed.replace(/[`*_~|]/g, '')}"`;
module.exports = { check, record, load, line, FILE };
