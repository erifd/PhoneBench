'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crashReason, driveOf, readReport } = require('../lib/crash');

const report = (x) => `${JSON.stringify({ app_name: 'qemu' })}\n${JSON.stringify(x, null, 1)}`;

test('crash: reads the reason from the newest macOS report', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ips-'));
  const began = Date.now();
  fs.writeFileSync(path.join(dir, 'qemu-system-aarch64-old.ips'), report({ exception: { type: 'OLD' } }));
  fs.utimesSync(path.join(dir, 'qemu-system-aarch64-old.ips'), 1, 1);
  fs.writeFileSync(path.join(dir, 'Safari-1.ips'), report({ exception: { type: 'WRONG' } }));
  assert.equal(await crashReason(began, dir, 1), null);
  fs.writeFileSync(path.join(dir, 'nimble_bridge-2026-12-30-183220.ips'), report({ exception: { type: 'EXC_CRASH' } }));
  assert.equal(await crashReason(began, dir, 1), 'nimble_bridge crashed. EXC_CRASH');
  fs.writeFileSync(path.join(dir, 'qemu-system-aarch64-2026-12-30-183219.ips'), report({ exception: { type: 'EXC_BAD_ACCESS', signal: 'SIGKILL (Code Signature Invalid)' }, termination: { indicator: 'Invalid Page' }, asi: { 'libsystem_c.dylib': ['abort() called'] } }));
  assert.equal(await crashReason(began, dir, 1), 'qemu-system-aarch64 crashed. EXC_BAD_ACCESS (SIGKILL (Code Signature Invalid)). Invalid Page. abort() called');
  assert.equal(readReport('not a report'), null);
});

test('crash: knows which drive a folder is on', () => {
  const mounts = '/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)\n/dev/disk3s5 on /System/Volumes/Data (apfs, local)\n/dev/disk5s1 on /Volumes/SSK (hfs, local)\n/dev/disk4s2 on /Volumes/SSK Drive (exfat, local, nodev, nosuid)\n';
  assert.deepEqual(driveOf('/Volumes/SSK Drive/andoid/emulator', mounts), { at: '/Volumes/SSK Drive', type: 'exfat' });
  assert.equal(driveOf('/Volumes/SSK/x', mounts).type, 'hfs');
  assert.equal(driveOf('/Users/a/Library/Android/sdk', mounts).type, 'apfs');
});
