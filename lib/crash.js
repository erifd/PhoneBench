'use strict';
// Finds out why the emulator died on a Mac, where it often says nothing itself.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, sleep } = require('./util');

/** What macOS wrote in a crash report (.ips): a line of JSON, then the report as JSON. */
function readReport(text) {
  try {
    const r = JSON.parse(text.slice(text.indexOf('\n') + 1));
    const e = r.exception || {};
    const t = r.termination || {};
    const extra = Object.values(r.asi || {}).flat().concat(t.reasons || [], t.details || []);
    const parts = [[e.type, e.signal && `(${e.signal})`].filter(Boolean).join(' '), t.indicator, ...extra].filter(Boolean).map((x) => String(x).trim());
    return [...new Set(parts)].join('. ').slice(0, 600) || null;
  } catch { return null; }
}

// The emulator and the helper programs in its folder. A crash in one of those can be the cause, or point to it.
const PROGRAMS = 'qemu-system|emulator|nimble_bridge|netsim|crashpad_handler|adb';

/** The reason in the emulator's crash report since `began`. macOS takes a few seconds to write one. */
async function crashReason(began, dir = path.join(os.homedir(), 'Library', 'Logs', 'DiagnosticReports'), tries = 8) {
  for (let i = 0; i < tries; i++) {
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => new RegExp(`^(${PROGRAMS}).*\\.ips$`).test(f)); } catch { /* none yet */ }
    const now = files.map((f) => ({ f: path.join(dir, f), at: fs.statSync(path.join(dir, f)).mtimeMs })).filter((x) => x.at >= began - 1000).sort((a, b) => /qemu|emulator/.test(path.basename(b.f)) - /qemu|emulator/.test(path.basename(a.f)) || b.at - a.at)[0];
    const why = now && readReport(fs.readFileSync(now.f, 'utf8'));
    if (why) return `${path.basename(now.f).split(/-20\d\d-/)[0]} crashed. ${why}`;
    await sleep(1000);
  }
  return null;
}

/** The drive a folder is really on, from what `mount` prints: { at, type }. */
function driveOf(folder, mounts) {
  return mounts.split('\n').map((l) => l.match(/^.+? on (\/.*) \((\w+)[,)]/)).filter(Boolean).map((m) => ({ at: m[1], type: m[2] }))
    .filter((d) => d.at === '/' || folder === d.at || folder.startsWith(`${d.at}/`)).sort((a, b) => b.at.length - a.at.length)[0] || null;
}

/** A warning when any of these is on a drive made for Windows (exFAT, FAT, NTFS), or null. `folders` is { name: folder }. */
async function driveProblem(folders, mounts) {
  mounts ??= (await run('/sbin/mount', [])).out;
  const bad = [];
  let drive;
  for (const [name, folder] of Object.entries(folders)) {
    let real;
    try { real = fs.realpathSync(folder); } catch { continue; }
    const d = driveOf(real, mounts);
    if (d && /^(exfat|msdos|ntfs)/i.test(d.type)) { bad.push(name); drive = d; }
  }
  if (!bad.length) return null;
  return `Your ${bad.join(' and ')} ${bad.length > 1 || bad[0].endsWith('s') ? 'are' : 'is'} on "${path.basename(drive.at)}", which is formatted as ${drive.type}. The emulator can get stuck or crash there. Move them to an APFS drive. The guide explains how to do that without erasing yours, under "Android files on an external drive".`;
}

/** What a stuck program is doing right now, from Apple's sample tool. */
async function sample(pid) {
  const out = path.join(os.tmpdir(), `phonebench-sample-${pid}.txt`);
  await run('/usr/bin/sample', [String(pid), '2', '-file', out], { timeout: 60000 });
  try { return fs.readFileSync(out, 'utf8').slice(0, 60000); } catch { return 'No sample could be taken.'; } finally { fs.rmSync(out, { force: true }); }
}

module.exports = { PROGRAMS, readReport, crashReason, driveOf, driveProblem, sample };
