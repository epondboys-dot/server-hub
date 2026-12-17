'use strict';
require('./isolate-home');
// Python tasks must be right: each reference passes every hidden test (trusted run, the Mac uses sandbox-exec).
const test=require('node:test'),assert=require('node:assert/strict');
const py=require('../exam-python');
const REF={
  slot_minutes:"def slot_minutes(s):\n    import re\n    m = re.fullmatch(r'(\\d{1,2}):(\\d{2}) ([AaPp][Mm])', s)\n    if not m:\n        raise ValueError(s)\n    h, mi = int(m.group(1)), int(m.group(2))\n    if not 1 <= h <= 12 or mi > 59:\n        raise ValueError(s)\n    return (h % 12 + (12 if m.group(3).lower() == 'pm' else 0)) * 60 + mi\n",
  half_hour_slots:"def half_hour_slots(start, end):\n    def mins(x):\n        h, m = x.split(':')\n        return int(h) * 60 + int(m)\n    def label(t):\n        h, m = divmod(t, 60)\n        return '%d:%02d %s' % (h % 12 or 12, m, 'AM' if h < 12 else 'PM')\n    return [label(t) for t in range(mins(start), mins(end), 30)]\n",
  moving_average:"def moving_average(values, n):\n    return [None if i + 1 < n else round(sum(values[i + 1 - n:i + 1]) / n, 2) for i in range(len(values))]\n",
  dedupe_bookings:"def dedupe_bookings(bookings):\n    seen, out = set(), []\n    for b in bookings:\n        k = (b['athlete'].strip().lower(), b['slot'])\n        if k not in seen:\n            seen.add(k)\n            out.append(b)\n    return out\n",
  normalize_phone:"def normalize_phone(s):\n    d = ''.join(c for c in s if c.isdigit())\n    if len(d) == 11 and d[0] == '1':\n        d = d[1:]\n    elif len(d) != 10:\n        return None\n    return '+1' + d\n",
  iso_duration_seconds:"def iso_duration_seconds(s):\n    import re\n    m = re.fullmatch(r'P(?:(\\d+)D)?(?:T(?:(\\d+)H)?(?:(\\d+)M)?(?:(\\d+)S)?)?', s)\n    if not m or s.endswith('T') or not any(m.groups()):\n        raise ValueError(s)\n    d, h, mi, se = (int(x) if x else 0 for x in m.groups())\n    return d * 86400 + h * 3600 + mi * 60 + se\n",
  parse_commands:"def parse_commands(text):\n    import re\n    out = []\n    for piece in re.split(r',|;|\\band\\b', text):\n        m = re.fullmatch(r'\\s*(approve|merge|discard|details)\\s+(t\\d+)\\s*', piece, re.I)\n        if m:\n            out.append([m.group(1).lower(), m.group(2).upper()])\n    return out\n",
  deep_merge:"def deep_merge(a, b):\n    import copy\n    out = copy.deepcopy(a)\n    for k, v in b.items():\n        out[k] = deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)\n    return out\n",
  batches:"def batches(items, n):\n    if n < 1:\n        raise ValueError(n)\n    return [items[i:i + n] for i in range(0, len(items), n)]\n",
  safe_filename:"def safe_filename(s):\n    import re\n    t = re.sub(r'[^A-Za-z0-9 ._-]', '', s).replace(' ', '_')\n    t = re.sub(r'_+', '_', t).lstrip('._')[:50]\n    return t or 'file'\n",
  busiest_day:"def busiest_day(sessions):\n    import datetime\n    if not sessions:\n        return None\n    names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']\n    counts = [0] * 7\n    for s in sessions:\n        counts[datetime.datetime.strptime(s, '%Y-%m-%d %H:%M').weekday()] += 1\n    return names[counts.index(max(counts))]\n",
};
test('python: 11 tasks, every reference passes every hidden test',()=>{
  process.env.EXAM_TRUSTED='1';
  try{
    assert.equal(py.tasks.length,11);
    for(const t of py.tasks){assert.ok(REF[t.fn],t.fn);const g=py.grade(t,REF[t.fn]);assert.equal(g.passed,t.tests.length,t.id+': '+JSON.stringify(g));}
    assert.equal(py.grade(py.tasks[0],'def other(): pass').error,'no function named slot_minutes');
  }finally{delete process.env.EXAM_TRUSTED;}
});
test('python: model code never runs without a sandbox',()=>{
  if(process.platform==='darwin')return;
  assert.match(py.grade(py.tasks[0],REF.slot_minutes).error,/no sandbox/);
});
test('python answers: code blocks and leaked reasoning',()=>{
  assert.equal(py.extract('x</think>```python\ndef f():\n    return 1\n```'),'def f():\n    return 1');
});
