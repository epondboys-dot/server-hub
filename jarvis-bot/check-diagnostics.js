'use strict';

// Only fixed labels cross the boundary from untrusted test output to a task.
const blockers=[
  [/browser isolation missing/i,'browser isolation missing'],
  [/\b(?:ENOSPC|no space left on device|disk quota exceeded)\b/i,'disk full'],
  [/\b(?:EACCES|EPERM|permission denied|operation not permitted)\b/i,'permission denied'],
  [/\b(?:ECONNREFUSED|ENETUNREACH|EAI_AGAIN|unreachable|could not resolve|connection refused)\b/i,'connection unavailable'],
  [/timed out|time limit|\bETIMEDOUT\b/i,'time limit'],
  [/executable doesn.t exist|browserType\.launch:.*executable.*missing/i,'browser unavailable'],
  [/\b(?:ModuleNotFoundError|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ENOENT)\b|cannot find module|no module named|command not found|dependencies missing|no such file or directory/i,'missing prerequisite'],
  // Only retry contention after excluding hard setup failures and timeouts.
  [/\b(?:EADDRINUSE|address already in use|port [0-9]+ is already in use|https?:\/\/127\.0\.0\.1:[0-9]+ is already used)\b/i,'port in use'],
  [/\b(?:SQLITE_(?:BUSY|LOCKED)(?:_[A-Z]+)?|sqlite3\.OperationalError:\s*database(?: table| schema)? is locked)\b/i,'database busy'],
  [/\b(?:EAGAIN|EBUSY|resource temporarily unavailable|device or resource busy)\b/i,'resource busy']
];
const defects=[
  [/\b(?:SyntaxError|IndentationError|TS\d{4})\b/i,'syntax or compiler error'],
  [/\b(?:TypeError|AttributeError|ReferenceError|NameError|KeyError|IndexError|ValueError)\b/i,'runtime error'],
  [/\b(?:AssertionError|ERR_ASSERTION|testCodeFailure|AssertionFailedError)\b|\bassertion failed\b/i,'assertion failed']
];
const unknown='check did not complete successfully';
const repairable=new Set(['runner reported failures','layout defect',...defects.map(([,reason])=>reason)]);

function classify(output) {
  if(output instanceof Error) {
    const reason=output.checkReason;
    if(typeof reason==='string' && (Object.hasOwn(guidance,reason) || reason===unknown)) return reason;
    output=output.message;
  }
  const text=String(output).replace(/\x1b\[[0-9;]*m/g,'');
  for(const [pattern,reason] of blockers) if(pattern.test(text)) return reason;
  for(const [pattern,reason] of defects) if(pattern.test(text)) return reason;
  if(/^\s*(?:not ok \d+\b|(?:#|ℹ) fail [1-9]\d*\s*$|FAILED \((?:errors|failures)=|[1-9]\d* failed\b)/mi.test(text))return 'runner reported failures';
  if(/not found|missing|doesn.t exist/i.test(text)) return 'missing prerequisite';
  return unknown;
}

function canRepair(results) {
  const failures=(results || []).filter(r=>r.status!=='passed' &&
    !(r.key==='layout' && r.reason==='build required' && results.some(b=>b.key==='build' && b.status==='failed')));
  return failures.length>0 && failures.every(r=>r.status==='failed' && repairable.has(r.reason));
}

const guidance={
  'test coverage changed':'Compare test discovery, skips and expected failures before accepting this repair.',
  'layout defect':'Reproduce overflow, clipping or an obstructed control at the reported viewport before editing.',
  'layout check unavailable':'Check the built home page, catalog navigation and WebKit before retrying.',
  'build required':'The layout check needs a successful build.',
  [unknown]:'Inspect the runner exit and local logs before changing code.',
  'resource busy':'Check for a busy file or process limit before retrying.',
  'database busy':'Check for overlapping SQLite writers or an open transaction. Leave database and lock files intact.',
  'runner reported failures':'Inspect failed, flaky or interrupted tests before accepting the result.',
  'disk full':'Check free disk space before retrying.',
  'permission denied':'Check file access for the Jarvis account.',
  'browser isolation missing':'Bring the isolated Playwright configuration into this worktree. Discard results from shared servers.',
  'port in use':'Check which service is using the test port.',
  'connection unavailable':'Check connectivity to the required service.',
  'time limit':'Check for a stalled process or a slow test.',
  'browser unavailable':'Verify the Playwright browser installation in the shared checkout.',
  'missing prerequisite':'Check the test runner and installed project dependencies.',
  'no passing tests reported':'Check test discovery and skipped tests.',
  'inconsistent test summary':'Check the runner summary for missing results or conflicting totals. Rerun before accepting this change.',
  'syntax or compiler error':'Check compilation of the changed files first.',
  'runtime error':'Reproduce the exception against the changed code.',
  'assertion failed':'Compare the failing assertion with behavior before the change.'
};

function advice(results) {
  const failed=(results || []).filter(r=>r.status!=='passed' && Object.hasOwn(guidance,r.reason));
  const first=failed.find(r=>!repairable.has(r.reason)) || failed[0];
  if(first?.reason==='port in use' && ['browser','firefox'].includes(first.key))
    return 'Wait for the isolated browser ports. Never reuse or stop another worktree’s server.';
  if(first?.reason==='time limit' && ['browser','firefox'].includes(first.key))
    return 'Browser suite incomplete. Reproduce the affected spec separately, then verify the full suite. A timeout alone does not identify a defect.';
  return first?guidance[first.reason]:'';
}

module.exports={classify,canRepair,advice};
