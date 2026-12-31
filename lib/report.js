'use strict';
// The debug report: one text file about this computer, the Android files, recent crashes and the logs.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('./util');
const { isWin, isMac, isArm } = require('./platform');
const debug = require('./debug');
const sdk = require('./sdk');
const { driveOf, PROGRAMS, sample } = require('./crash');

const tail = (f, max) => {
  const size = fs.statSync(f).size;
  const fd = fs.openSync(f, 'r');
  try {
    const b = Buffer.alloc(Math.min(size, max));
    fs.readSync(fd, b, 0, b.length, size - b.length);
    return `${size > max ? `(the last ${max / 1024} KB)\n` : ''}${b}`;
  } finally { fs.closeSync(fd); }
};
/** The newest files in a folder whose names match. */
const newest = (dir, re, n) => {
  try {
    return fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f))
      .map((f) => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => b.at - a.at).slice(0, n).map((x) => x.f);
  } catch { return []; }
};

async function makeReport({ version, root, avdHome, java, xcode, settings }) {
  debug.flush();
  const parts = [];
  const add = async (title, make) => {
    let text;
    try { text = await make(); } catch (e) { text = `Could not read this: ${e.message}`; }
    if (text) parts.push(`===== ${title} =====\n${String(text).trim()}\n`);
  };
  const say = async (cmd, args, opts) => {
    const r = await run(cmd, args, { timeout: 30000, ...opts });
    return `$ ${path.basename(cmd)} ${args.join(' ')}\n${r.out.trim()}\n(${r.signal || `code ${r.code}`})`;
  };
  const tools = sdk.paths(root);
  const mounts = isMac ? (await run('/sbin/mount', [])).out : '';

  await add('Phonebench', () => `Version ${version}, ${process.platform} ${process.arch}${isMac ? `, ${isArm ? 'Apple' : 'Intel'} chip` : ''}\nMade ${new Date().toISOString()}\nDebug logs are ${debug.isOn() ? 'on' : 'off, so the log of what Phonebench ran may be missing or old'}`);
  await add('Computer', async () => [
    `${os.version()} ${os.release()}`, isMac && await say('/usr/bin/sw_vers', []),
    `${os.cpus()[0]?.model}, ${os.cpus().length} cores`, `Memory: ${(os.totalmem() / 2 ** 30).toFixed(1)} GB, ${(os.freemem() / 2 ** 30).toFixed(1)} GB free`,
  ].filter(Boolean).join('\n'));
  await add('Folders', async () => {
    const lines = [];
    for (const [name, dir] of [['Android files', root], ['Emulator', path.join(root, 'emulator')], ['System images', path.join(root, 'system-images')], ['Phones', avdHome], ['Temporary files', os.tmpdir()]]) {
      if (!fs.existsSync(dir)) { lines.push(`${name}: ${dir} (missing)`); continue; }
      const real = fs.realpathSync(dir);
      const s = await fs.promises.statfs(real);
      const drive = mounts && driveOf(real, mounts);
      lines.push(`${name}: ${dir}${real === dir ? '' : ` -> ${real}`}, ${(s.bavail * s.bsize / 2 ** 30).toFixed(1)} GB free${drive ? `, ${drive.type} drive at ${drive.at}` : ''}`);
    }
    return `${lines.join('\n')}\nJava: ${java || 'not found'}${isMac ? `\nXcode: ${xcode || 'not found'}` : ''}`;
  });
  await add('Settings', () => JSON.stringify(settings, null, 1));
  await add('Emulator', async () => {
    if (!fs.existsSync(tools.emulator)) return 'Not downloaded';
    const opts = { env: sdk.env(root) };
    return [`Folder: ${fs.readdirSync(path.join(root, 'emulator')).join(', ')}`, await say(tools.emulator, ['-version'], opts), await say(tools.emulator, ['-accel-check'], opts), fs.existsSync(tools.adb) && await say(tools.adb, ['devices', '-l'], opts)].filter(Boolean).join('\n\n');
  });
  if (isMac) {
    await add('Emulators running now', async () => {
      const all = (await run('/bin/ps', ['-axo', 'pid,etime,stat,command'])).out.split('\n').filter((l) => /qemu-system|\/emulator\/emulator/.test(l));
      const out = [...all];
      for (const l of all.slice(0, 2)) out.push(`What ${l.trim().split(/\s+/)[0]} is doing:\n${await sample(l.trim().split(/\s+/)[0])}`);
      return out.join('\n') || 'None';
    });
    await add("Apple's signature check of the emulator", async () => {
      const at = path.join(root, 'emulator', 'qemu', `darwin-${isArm ? 'aarch64' : 'x86_64'}`);
      const out = [];
      for (const f of [tools.emulator, path.join(root, 'emulator', 'nimble_bridge'), ...newest(at, /^qemu-system-[a-z0-9_]+(-headless)?$/, 6)]) out.push(await say('/usr/bin/codesign', ['--verify', '--strict', '--verbose=2', f]));
      return out.join('\n\n');
    });
    await add('What macOS logged about the emulator in the last 10 minutes', async () => {
      const r = await run('/usr/bin/log', ['show', '--last', '10m', '--style', 'compact', '--predicate', '(process == "kernel" OR process == "amfid" OR process == "syspolicyd" OR process == "ReportCrash") AND (eventMessage CONTAINS "qemu-system" OR eventMessage CONTAINS "/emulator" OR eventMessage CONTAINS "nimble_bridge")'], { timeout: 90000 });
      return r.out.split('\n').slice(-150).join('\n');
    });
  }
  await add('Phones', () => newest(avdHome, /\.avd$/, 20).map((d) => {
    const f = path.join(d, 'config.ini');
    return `${path.basename(d)}: ${fs.readdirSync(d).join(', ')}\n${fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '(no config.ini)'}`;
  }).join('\n'));
  if (isMac) for (const f of newest(path.join(os.homedir(), 'Library', 'Logs', 'DiagnosticReports'), new RegExp(`^(${PROGRAMS}|Phonebench).*\\.ips$`), 5)) await add(`Crash report ${path.basename(f)}`, () => fs.readFileSync(f, 'utf8').slice(0, 80000));
  for (const f of newest(os.tmpdir(), /^phonebench-emulator-\d+\.log$/, 3)) await add(`The emulator's own log, ${path.basename(f)}, ${fs.statSync(f).mtime.toISOString()}`, () => tail(f, 512 * 1024));
  if (settings.debugFile && fs.existsSync(settings.debugFile)) await add('What Phonebench did', () => tail(settings.debugFile, 4096 * 1024));
  const text = debug.clean(parts.join('\n'));
  return isWin ? text.replace(/\r?\n/g, '\r\n') : text;
}

module.exports = { makeReport };
