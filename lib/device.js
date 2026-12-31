'use strict';
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { run, sleep, isWin } = require('./util');
const { host, isMac } = require('./platform');
const { crashReason, driveProblem, sample } = require('./crash');
const debug = require('./debug');
const sdk = require('./sdk');

const names = new Map(); // serial -> avd id
const starting = new Map(); // avd id -> {serial, child}

const adb = (root, args, opts) => run(sdk.paths(root).adb, args, { env: sdk.env(root), ...opts });

/** Running emulators, whoever started them: {avdId: {serial, state}} */
async function running(root) {
  const out = {};
  for (const [id, s] of starting) out[id] = { serial: s.serial, state: 'booting' };
  if (!fs.existsSync(sdk.paths(root).adb)) return out;
  const r = await adb(root, ['devices'], { timeout: 15000 });
  const seen = new Set();
  for (const [, serial, state] of r.out.matchAll(/^(emulator-\d+)\s+(\w+)/gm)) {
    seen.add(serial);
    if (!names.has(serial)) {
      const n = await adb(root, ['-s', serial, 'emu', 'avd', 'name'], { timeout: 5000 });
      const id = n.out.split(/\r?\n/)[0].trim();
      if (n.code !== 0 || !id || /^(error|\* )/i.test(id)) continue;
      names.set(serial, id);
    }
    const id = names.get(serial);
    let s = 'booting';
    if (state === 'device' && !starting.has(id)) {
      const b = await adb(root, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], { timeout: 5000 });
      if (b.out.trim() === '1') s = 'ready';
    }
    out[id] = { serial, state: s };
  }
  for (const s of names.keys()) if (!seen.has(s)) names.delete(s);
  return out;
}

const portFree = (port) => new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(false));
  s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
});

async function freePort() {
  const used = new Set([...starting.values()].map((s) => Number(s.serial.split('-')[1])));
  for (let p = 5554; p <= 5680; p += 2) if (!used.has(p) && await portFree(p) && await portFree(p + 1)) return p;
  throw new Error('No free emulator port.');
}

/** Start a device and resolve with its serial once Android has finished booting. */
async function start(root, avd, { wipe, cold }, say = () => {}) {
  const live = (await running(root))[avd.id];
  if (live) return live.serial;
  // Before the long wait, not after it.
  const drive = isMac ? await driveProblem({ emulator: path.join(root, 'emulator'), phones: avd.dir }).catch(() => null) : null;
  if (drive) say(drive, 'warn');
  const port = await freePort();
  const serial = `emulator-${port}`;
  const args = ['-avd', avd.id, '-port', String(port)];
  if (wipe) args.push('-wipe-data');
  if (cold) args.push('-no-snapshot-load');
  if (debug.isOn()) args.push('-verbose');
  // Detached, with output going to a file, so the phone keeps running if this app closes.
  const logFile = path.join(os.tmpdir(), `phonebench-${serial}.log`);
  const fd = fs.openSync(logFile, 'w');
  const child = spawn(sdk.paths(root).emulator, args, {
    env: sdk.env(root), cwd: path.join(root, 'emulator'), stdio: ['ignore', fd, fd], detached: true, windowsHide: true,
  });
  fs.closeSync(fd);
  child.unref();
  debug.write(`STARTED ${sdk.paths(root).emulator} ${args.join(' ')}\n  process ${child.pid}, its own log is ${logFile}`);
  let failure = null;
  const me = { serial, child, stopped: false };
  const began = Date.now();
  child.on('error', (e) => { failure = e.message; });
  child.on('exit', async (code, signal) => {
    debug.write(`EMULATOR ${serial} ended: ${signal ? `stopped by ${signal}` : `code ${code}`}\n${fs.readFileSync(logFile, 'utf8').slice(-60000)}`);
    if (failure || me.stopped) return;
    const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).filter(Boolean);
    const bad = lines.filter((l) => /ERROR|FATAL|PANIC/.test(l));
    const said = `The emulator closed before Android finished booting (${signal ? `stopped by ${signal}` : `code ${code}`}).\n${(debug.isOn() ? lines.slice(-40) : (bad.length ? bad : lines).slice(-4)).join('\n')}`;
    const more = [];
    if (isMac) {
      const why = signal && await crashReason(began).catch(() => null);
      if (why) more.push(`macOS says: ${why}`);
    }
    failure = [said, ...more].join('\n');
  });
  starting.set(avd.id, me);
  names.set(serial, avd.id);
  try {
    const end = began + 8 * 60000;
    let met = false; // whether adb has seen the phone at all
    let told = false;
    for (;;) {
      if (me.stopped) throw new Error('Stopped before Android finished starting.');
      if (failure) throw new Error(failure);
      if (!met && !told && Date.now() > began + 2 * 60000) {
        told = true;
        say(`No sign of the phone after 2 minutes, so the emulator may be stuck. You can press Stop.${drive ? ' The drive is the likely reason.' : ''}`, 'warn');
        if (debug.isOn() && isMac) debug.write(`WHAT THE EMULATOR IS DOING\n${await sample(child.pid)}`);
      }
      if (Date.now() > end) {
        if (met) throw new Error('Android did not finish booting within 8 minutes.');
        kill(child.pid); // it will never answer, and it would keep the phone and port busy
        throw new Error(`The emulator got stuck: the phone never appeared in 8 minutes, so it was closed.${drive ? ` ${drive}` : ''}`);
      }
      const r = await adb(root, ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'], { timeout: 8000 });
      if (!/not found|no devices/i.test(r.out)) met = true;
      if (r.code === 0 && r.out.trim() === '1') break;
      await sleep(1500);
    }
    await matchDensity(root, serial, avd.density);
    return serial;
  } finally { starting.delete(avd.id); }
}

/** The emulator may round unusual densities; correct it so dp sizes match the phone. */
async function matchDensity(root, serial, density) {
  const r = await adb(root, ['-s', serial, 'shell', 'wm', 'density']);
  const physical = Number(r.out.match(/Physical density: (\d+)/)?.[1]);
  if (physical && physical !== density && !/Override/.test(r.out)) {
    await adb(root, ['-s', serial, 'shell', 'wm', 'density', String(density)]);
  }
}

/** End an emulator that doesn't listen. */
async function kill(pid) {
  if (isWin) { await run('taskkill', ['/pid', String(pid), '/t', '/f']); return; }
  try { process.kill(-pid); } catch (e) { if (e.code !== 'ESRCH') throw e; } // already gone
}

async function stop(root, id) {
  const s = starting.get(id);
  if (s) s.stopped = true;
  const live = (await running(root))[id];
  const r = live ? await adb(root, ['-s', live.serial, 'emu', 'kill']) : { code: 1 };
  if (r.code !== 0 && s) await kill(s.child.pid);
  else if (r.code !== 0) throw new Error('Could not stop the device. Close its window instead.');
}

async function serialFor(root, id) {
  const live = (await running(root))[id];
  if (live?.state !== 'ready') throw new Error('Start the device first.');
  return live.serial;
}

const INSTALL_HINTS = [
  ['UPDATE_INCOMPATIBLE', 'A copy signed with a different key is already on the device. Uninstall it there first.'],
  ['VERSION_DOWNGRADE', 'A newer version is already on the device. Uninstall it there first.'],
  ['NO_MATCHING_ABIS', host.abi === 'x86_64'
    ? 'This app only contains native code for ARM phones. Add "x86_64" to abiFilters, or use a Google APIs / Play Store device with Android 11 or newer.'
    : 'This app has no native code for 64-bit ARM phones. Add "arm64-v8a" to abiFilters.'],
  ['OLDER_SDK', "This device's Android version is lower than the app's minSdk. Use a device with a newer version."],
  ['INSUFFICIENT_STORAGE', 'The device is out of storage. Reset it or create one with more.'],
];

async function installApk(root, serial, apk) {
  const r = await adb(root, ['-s', serial, 'install', '-r', '-t', apk], { timeout: 300000 });
  if (r.code !== 0 || /Failure \[/.test(r.out)) {
    const hint = INSTALL_HINTS.find(([k]) => r.out.includes(k));
    throw new Error(`Install failed. ${hint ? hint[1] : r.out.trim().slice(-400)}`);
  }
}

async function launch(root, serial, appId) {
  if (!/^[A-Za-z][\w.]*$/.test(appId)) throw new Error('Bad application id.');
  const r = await adb(root, ['-s', serial, 'shell', 'monkey', '-p', appId, '-c', 'android.intent.category.LAUNCHER', '1']);
  if (/No activities found/.test(r.out)) throw new Error('Installed, but the app has no launcher activity to open.');
  if (r.code !== 0) throw new Error(`Could not open the app. ${r.out.trim().slice(-300)}`);
}

let logcat = null;
function stopLog() { logcat?.kill(); logcat = null; }

/** Stream one app's log lines. */
async function followLog(root, serial, appId, log) {
  stopLog();
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) {
    pid = (await adb(root, ['-s', serial, 'shell', 'pidof', appId])).out.trim().split(/\s+/)[0];
    if (!/^\d+$/.test(pid)) { pid = ''; await sleep(300); }
  }
  // An app that dies at launch has no pid; its stack trace is in the crash buffer.
  const args = pid ? ['logcat', '-v', 'time', `--pid=${pid}`] : ['logcat', '-b', 'crash', '-d', '-t', '60'];
  if (!pid) log('The app closed right after opening. Latest crash:', 'error');
  await new Promise((resolve) => {
    run(sdk.paths(root).adb, ['-s', serial, ...args], {
      env: sdk.env(root), timeout: 0,
      onSpawn: (c) => { logcat = c; resolve(); },
      onLine: (l) => log(l, / [EF]\//.test(l) ? 'error' : / W\//.test(l) ? 'warn' : 'app'),
    }).then(resolve);
  });
}

module.exports = { adb, running, start, stop, serialFor, installApk, launch, followLog, stopLog };
