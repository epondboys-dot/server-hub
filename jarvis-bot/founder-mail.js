'use strict';
// Dec 9 (founder test): founders ask in plain words ("send an email to x@y.com saying "Test""). Jarvis never sends
// mail, so a request like that becomes a Bridges Gmail draft for someone to review and send. Explicit `mail ...`,
// `drive ...` and `google ...` commands are handled by the caller before this.
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;

function naturalDraft(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || /^(?:bridges\s+)?(?:mail|drive|google)\b/i.test(t)) return null;
  if (!/\b(?:send|write|draft|compose|shoot|e-?mail)\b/i.test(t) || !/\b(?:e-?mails?|mail|message|note)\b/i.test(t)) return null;
  const to = ADDRESS.exec(t)?.[0];
  if (!to) return null;
  const quoted = /[“"]([^“”"]{1,200})[”"]/.exec(t)?.[1]?.trim();
  const rest = /\b(?:about|regarding|saying|that says)\s+(.{1,300})$/i.exec(t)?.[1];
  const subject = (quoted || rest || '').replace(/[.!?]+$/, '').trim().slice(0, 150);
  // "saying "Test" in the subject and the body": use their words as the body too, instead of writing one.
  const body = quoted && /\bbody\b/i.test(t) ? quoted : null;
  return { to, subject: subject || null, body };
}

module.exports = { naturalDraft };
