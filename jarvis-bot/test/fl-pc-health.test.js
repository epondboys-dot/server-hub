'use strict';
require('./isolate-home');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const intake = require('../health-intake');
const health = require('../health');

const line = '@@health ' + JSON.stringify({ machine: 'FL PC', gpu: { name: 'NVIDIA GeForce RTX 4080', temp: 52, util: 7, memUsed: 1200, memTotal: 16384 },
  volumes: [{ drive: 'C:', freeGB: 120, sizeGB: 930 }, { drive: '../x', freeGB: 1, sizeGB: 2 }], memFreeGB: 20.5, memTotalGB: 64, uptimeHours: 30, cpuLoad: 12,
  disks: [{ name: 'Samsung SSD 990', health: 'Healthy', temp: 41, wear: 3 }], rebootPending: false, evil: '<script>' });

test('the FL PC push keeps only known readings, for known machines only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-'));
  assert.equal(intake.accept('fl-pc', 'noise\n' + line, { dir, now: 1000 }), 'ok');
  const got = intake.latest('fl-pc', { dir });
  assert.equal(got.at, 1000);
  assert.equal(got.health.gpu.temp, 52);
  assert.deepEqual(got.health.volumes.map(v => v.drive), ['C:'], 'odd drive names dropped');
  assert.equal(got.health.evil, undefined);
  assert.equal(intake.accept('pa-pc', line, { dir }), 'unknown machine');
  assert.equal(intake.accept('fl-pc', 'hello', { dir }), 'no reading');
  assert.equal(intake.accept('fl-pc', '@@health [1,2]', { dir }), 'no reading');
});

test('health shows the FL PC from its last push, and an old push as asleep or off', () => {
  const t = health._test.T({});
  const j = intake.clean(JSON.parse(line.slice(9)));
  const fresh = health._test.flPcReadings(t, { latest: () => ({ at: 1e6, health: j }), now: 1e6 + 5 * 60e3 });
  assert.ok(fresh.online);
  assert.ok(fresh.readings.some(r => r.key === 'fl.gpuTemp' && /126°F/.test(r.value)));
  assert.ok(fresh.readings.some(r => r.key === 'fl.vol.C:'));
  assert.ok(!fresh.readings.some(r => /autologon|sshStartup/.test(r.key)), 'PA-only lines left out');
  const stale = health._test.flPcReadings(t, { latest: () => ({ at: Date.now() - 3 * 36e5, health: j }), now: Date.now() });
  assert.equal(stale.online, false);
  assert.match(stale.note, /off or asleep \(normal.*last report 3 h ago/);
  assert.match(health._test.flPcReadings(t, { latest: () => null }).note, /not set up/);
});

test('the FL PC being off never alerts, and going off is not "back to normal"', () => {
  const warn = { machines: [{ name: 'FL PC', online: true, readings: [{ key: 'fl.vol.C:', label: 'Drive C', value: '5 GB free of 231 (2%)', level: 'bad' }] }] };
  assert.equal(health.alerts(warn).length, 1);
  const off = { machines: [{ name: 'FL PC', online: false, readings: [], note: 'off or asleep' }] };
  assert.deepEqual(health.alerts(off), []);
  const back = { machines: [{ name: 'FL PC', online: true, readings: [{ key: 'fl.vol.C:', label: 'Drive C', value: '90 GB free', level: 'ok' }] }] };
  assert.match(health.alerts(back).join(), /Back to normal: FL PC drive c/);
});
