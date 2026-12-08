'use strict';
// Typo help (owner, Dec 8: "capapbilities" fell through to chat). A message that is a misspelling of one of these
// READ-ONLY commands runs as that command, and Jarvis says which one he read it as. Commands that change anything
// (update, merge, build, push, kill switch, approve, imagine, mail draft …) are never on this list, so a typo can
// never trigger them.
const SAFE = ['help', 'health', 'status', 'capabilities', 'learning', 'training', 'phrases', 'playbook', 'tasks', 'usage',
  'models', 'agents', 'briefing', 'knowledge', 'updates', 'summary', 'temps', 'backup', 'ups', 'update status', 'learn status',
  'memory audit', 'sixes status', 'crease status', 'x3 status', 'x3 schedule', 'x3 brief', 'x3 week', 'x3 permissions',
  'bridges status', 'bridges digest', 'google status', 'bridges google status', 'mail summary', 'bridges mail summary',
  'health help'];

const ACTING = ['update', 'update tools', 'update desk', 'update everything', 'learn', 'reset', 'kill switch', 'restart jarvis', 'reload',
  'build sixes', 'push sixes', 'commit sixes', 'test crease', 'push crease', 'commit crease', 'clear queue', 'confirm build',
  'confirm push', 'confirm commit', 'confirm restart', 'checkpoint sixes', 'checkpoint crease', 'restart pa pc'];

// Damerau-Levenshtein (adjacent swaps count as one edit: "capapbilities", "helath").
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const cost = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

// The command a typo most likely meant, or null (exact commands, other text, or a tie between two commands).
function correct(text) {
  const t = String(text || '').toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  if (t.length < 4 || t.length > 30 || SAFE.includes(t)) return null;
  const words = t.split(' ').length;
  const scored = SAFE.filter(c => c.split(' ').length === words).map(c => ({ c, d: distance(t, c) })).sort((x, y) => x.d - y.d);
  if (!scored.length) return null;
  const [best, next] = scored, limit = best.c.length <= 6 ? 1 : 2;
  // If the typo is at least as close to a command that changes something ("upadte" → update), don't guess at all.
  if (ACTING.some(c => c.split(' ').length === words && distance(t, c) <= best.d)) return null;
  return best.d > 0 && best.d <= limit && (!next || next.d > best.d) ? best.c : null;
}

module.exports = { correct, distance, SAFE };
