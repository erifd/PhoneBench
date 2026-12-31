'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const device = require('../lib/device');
const project = require('../lib/project');

test('device: stopping a phone that is still starting says so, and twice is fine', { skip: process.platform === 'win32' }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-'));
  const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), `#!/bin/sh\n${s}\n`, { mode: 0o755 }); };
  w('emulator/emulator', 'exec sleep 60');
  w('platform-tools/adb', "echo \"adb: device 'x' not found\"; exit 1");
  const start = device.start(root, { id: 'p', density: 400, dir: root }, {});
  const ended = assert.rejects(start, /^Error: Stopped before Android finished starting/);
  while ((await device.running(root)).p?.state !== 'booting') await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 200));
  await Promise.all([device.stop(root, 'p'), device.stop(root, 'p')]);
  await ended;
  assert.deepEqual(await device.running(root), {});
});

test('project: skips Java versions that are too old', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jdk-'));
  const v = (x) => { fs.writeFileSync(path.join(d, 'release'), `IMPLEMENTOR="Azul"\nJAVA_VERSION="${x}"\n`); return project.javaVersion(d); };
  assert.deepEqual([v('1.8.0_472'), v('17.0.13'), v('21')], [8, 17, 21]);
  assert.equal(project.javaVersion(path.join(d, 'none')), null);
});
