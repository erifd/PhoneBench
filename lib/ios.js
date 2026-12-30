'use strict';
// iPhones and iPads, on a Mac only. Apple's simulator comes with Xcode, and simctl controls it.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, cmpVersion, sleep } = require('./util');
const { isMac } = require('./platform');

const FAKE = process.env.PHONEBENCH_XCODE; // a stand-in Xcode for the tests
const supported = isMac || !!FAKE;
const GET_XCODE = 'macappstore://apps.apple.com/app/xcode/id497799835';
const owns = (id) => /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/i.test(String(id));

/** Xcode's developer folder: the one chosen on this Mac, else any Xcode in Applications. */
function xcode() {
  if (!supported) return null;
  const list = FAKE ? [FAKE] : [];
  if (!FAKE) {
    try { list.push(fs.readlinkSync('/var/db/xcode_select_link')); } catch { /* never chosen */ }
    for (const d of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      try { list.push(...fs.readdirSync(d).filter((n) => /^Xcode.*\.app$/.test(n)).sort().map((n) => path.join(d, n, 'Contents', 'Developer'))); } catch { /* none */ }
    }
  }
  return list.find((d) => fs.existsSync(path.join(d, 'usr', 'bin', 'simctl'))) || null;
}

function tool(name, args, opts = {}) {
  const dev = xcode();
  if (!dev) throw new Error('Xcode is not installed. iPhones need it.');
  const have = (process.env.PATH || '').split(':');
  // Apps opened from the Finder don't get the terminal's PATH, which build scripts often need.
  const PATH = [...have, ...['/opt/homebrew/bin', '/usr/local/bin'].filter((d) => !have.includes(d))].filter(Boolean).join(':');
  return run(path.join(dev, 'usr', 'bin', name), args, { ...opts, env: { ...process.env, PATH, DEVELOPER_DIR: dev, ...opts.env } });
}
async function sim(args, what, opts = {}) {
  const r = await tool('simctl', args, { timeout: 60000, ...opts });
  if (r.code !== 0) throw new Error(`${what} ${reason(r.out)}`);
  return r;
}
/** The useful part of simctl's message, which starts with a line of codes. */
function reason(out) {
  const lines = String(out).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^(An error was encountered|Underlying error)/.test(l));
  return lines.slice(0, 3).join(' ').slice(0, 400) || 'Xcode gave no reason.';
}
// The first question after Xcode is installed or the Mac starts can take minutes, while Apple's simulator service wakes up.
const PATIENT = 5 * 60000;
async function json(name, args, timeout = 30000) {
  const r = await tool(name, args, { timeout, binary: true }); // binary: only what it printed, without warnings
  try { return JSON.parse(r.out.toString()); } catch { return null; }
}

/* ---- What can be made ---- */
const sizes = new Map();
/** Screen size in pixels, and pixels per inch, from the model's own description. */
async function screenSize(type) {
  if (sizes.has(type.identifier)) return sizes.get(type.identifier);
  let size = { width: 1179, height: 2556, density: 460 };
  if (type.bundlePath) {
    const r = await run('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', path.join(type.bundlePath, 'Contents', 'Resources', 'profile.plist')], { binary: true });
    const n = (k) => Number(r.out.toString().match(new RegExp(`<key>${k}</key>\\s*<(?:integer|real)>([\\d.]+)<`))?.[1]);
    if (n('mainScreenWidth') && n('mainScreenHeight')) size = { width: n('mainScreenWidth'), height: n('mainScreenHeight'), density: n('mainScreenWidthDPI') || 460 };
  }
  sizes.set(type.identifier, size);
  return size;
}

const mobile = (t) => ['iPhone', 'iPad'].includes(t.productFamily);
/** state: noxcode, setup (Xcode refused, and `why` says what it told us), slow (no answer) or ready. */
async function info() {
  if (!xcode()) return { state: 'noxcode', types: [], versions: [] };
  const r = await tool('simctl', ['list', '-j', 'devicetypes', 'runtimes'], { timeout: PATIENT, binary: true });
  let got = null;
  try { got = JSON.parse(r.out.toString()); } catch { /* it said why in err */ }
  if (!got?.devicetypes) return { state: r.timedOut ? 'slow' : 'setup', why: reason(r.err || ''), types: [], versions: [] };
  const versions = (got.runtimes || []).filter((r) => r.isAvailable && /SimRuntime\.iOS-/.test(r.identifier))
    .map((r) => ({ id: r.identifier, version: r.version, types: (r.supportedDeviceTypes || []).map((t) => t.identifier) }))
    .sort((a, b) => cmpVersion(b.version, a.version));
  const usable = (t) => (versions.length ? versions.some((v) => v.types.includes(t.identifier)) : !t.maxRuntimeVersion || t.maxRuntimeVersion >= 4294967295);
  const types = got.devicetypes.filter((t) => mobile(t) && usable(t)).reverse();
  return { state: 'ready', versions, types: types.map((t) => ({ id: t.identifier, name: t.name, family: t.productFamily })) };
}

/** Get the newest iOS from Apple. Xcode does the download and the checking. */
async function downloadIos(onProgress, signal) {
  onProgress(null);
  let child;
  const stop = () => child?.kill();
  signal.addEventListener('abort', stop);
  const r = await tool('xcodebuild', ['-downloadPlatform', 'iOS'], {
    timeout: 0, onSpawn: (c) => {
      child = c;
      c.stdout.on('data', (b) => { const p = b.toString().match(/([\d.]+)%/g)?.pop(); if (p) onProgress(parseFloat(p) / 100); });
    },
  });
  signal.removeEventListener('abort', stop);
  signal.throwIfAborted();
  if (r.code !== 0) throw new Error(`iOS could not be downloaded. ${reason(r.out.split(/[\r\n]+/).slice(-3).join('\n'))}`);
}

async function create({ name, type, version }) {
  const now = await info();
  const v = version ? now.versions.find((x) => x.id === version) : now.versions.find((x) => x.types.includes(type));
  if (!v || !v.types.includes(type)) throw new Error('That model and iOS version don\'t go together. Pick another one.');
  const clean = String(name).replace(/[\r\n]+/g, ' ').replace(/^[-\s]+/, '').trim().slice(0, 60);
  if (!clean) throw new Error('Give the phone a name.');
  const r = await sim(['create', clean, type, v.id], 'The phone could not be created.', { binary: true });
  const id = r.out.toString().trim();
  if (!owns(id)) throw new Error('The phone could not be created.');
  return id;
}

/* ---- Phones ---- */
const starting = new Set();
let types = null;
/** The phones made here, plus any that are already running. Xcode adds a dozen of its own, which would fill the bench. */
async function list(mine = []) {
  if (!xcode()) return [];
  const got = await json('simctl', ['list', '-j', 'devices'], PATIENT);
  if (!got?.devices) return [];
  const found = [];
  for (const [runtime, all] of Object.entries(got.devices)) {
    const m = runtime.match(/SimRuntime\.iOS-([\d-]+)$/);
    if (!m) continue;
    for (const d of all) {
      if (d.isAvailable === false || !(mine.includes(d.udid) || d.state === 'Booted')) continue;
      types ??= (await json('simctl', ['list', '-j', 'devicetypes'], PATIENT))?.devicetypes;
      const type = types?.find((t) => t.identifier === d.deviceTypeIdentifier) || { identifier: d.deviceTypeIdentifier };
      found.push({
        id: d.udid, serial: d.udid, name: d.name, ios: true, api: m[1].replace(/-/g, '.'), ...await screenSize(type),
        state: starting.has(d.udid) || d.state === 'Booting' ? 'booting' : d.state === 'Booted' ? 'ready' : 'off',
      });
    }
  }
  return found;
}

let asking = null;
let last = [];
/** The same list for the window, which must not wait: after 3 seconds it gets the last one we know. */
function glance(mine = []) {
  const key = mine.join();
  if (asking?.key !== key) {
    const now = { key };
    now.answer = list(mine).then((l) => { last = l; return l; }).finally(() => { if (asking === now) asking = null; });
    now.answer.catch(() => {});
    asking = now;
  }
  return Promise.race([asking.answer, sleep(3000).then(() => last)]);
}

/** Show the phone's window. Xcode 27 replaced the Simulator app with Device Hub. */
async function show(id) {
  const dev = xcode();
  const hub = path.join(dev, '..', 'Applications', 'DeviceHub.app');
  const args = fs.existsSync(hub) ? ['-a', hub, `devices://device/open?id=${id}`] : ['-a', path.join(dev, 'Applications', 'Simulator.app'), '--args', '-CurrentDeviceUDID', id];
  return (await run('/usr/bin/open', args)).code === 0;
}

async function start(id, { wipe } = {}) {
  if (starting.has(id)) return;
  starting.add(id);
  try {
    if (wipe) await sim(['erase', id], 'The phone could not be erased.');
    const r = await tool('simctl', ['boot', id], { timeout: 120000 });
    if (r.code !== 0 && !/current state: Booted/i.test(r.out)) throw new Error(`The phone could not start. ${reason(r.out)}`);
    await show(id);
    await sim(['bootstatus', id], 'The phone did not finish starting.', { timeout: 8 * 60000 });
  } finally { starting.delete(id); }
}
const stop = (id) => { stopLog(); return sim(['shutdown', id], 'The phone could not be stopped.'); };
const remove = (id) => sim(['delete', id], 'The phone could not be deleted.');

async function screenshot(id, file, type = 'png', timeout = 60000) {
  await sim(['io', id, 'screenshot', `--type=${type}`, file], 'The screenshot failed.', { timeout });
  return file;
}
async function preview(id) {
  const file = path.join(os.tmpdir(), `phonebench-${id}.jpg`);
  try { await screenshot(id, file, 'jpeg', 15000); return `data:image/jpeg;base64,${fs.readFileSync(file, 'base64')}`; } catch { return null; }
}
async function toggleDark(id) {
  const now = await sim(['ui', id, 'appearance'], 'Dark mode could not be changed.');
  await sim(['ui', id, 'appearance', /dark/.test(now.out) ? 'light' : 'dark'], 'Dark mode could not be changed.');
}
async function install(id, app) {
  if (!fs.existsSync(path.join(app, 'Info.plist'))) throw new Error('Choose an iPhone app built for the simulator. It ends in .app and has an Info.plist inside.');
  await sim(['install', id, app], 'Install failed. Apps built for a real iPhone or from the App Store don\'t run here.', { timeout: 300000 });
}

/* ---- Projects ---- */
/** The Xcode workspace or project in a folder, or null. A workspace comes first because it includes the packages. */
function projectFile(dir) {
  let all = [];
  try { all = fs.readdirSync(dir).sort(); } catch { return null; }
  const f = all.find((n) => n.endsWith('.xcworkspace')) || all.find((n) => n.endsWith('.xcodeproj'));
  return f ? path.join(dir, f) : null;
}
const which = (file) => [file.endsWith('.xcworkspace') ? '-workspace' : '-project', file];

async function schemes(dir) {
  if (!xcode()) throw new Error('This is an iPhone project, which needs Xcode. Install it from the App Store first.');
  const got = await json('xcodebuild', ['-list', '-json', ...which(projectFile(dir))], 180000);
  const names = (got?.workspace || got?.project)?.schemes?.filter((s) => !/^(Pods(-.*)?|Phonebench)$/.test(s)) || [];
  if (!names.length) throw new Error('Xcode found nothing to run in this project. Open it once in Xcode, then try again.');
  const main = path.basename(projectFile(dir)).replace(/\.\w+$/, '');
  return names.sort((a, b) => (b === main) - (a === main));
}

/** Open a project in Xcode. */
async function edit(dir) {
  if (!xcode()) throw new Error('Xcode is not installed. Get it from the App Store first.');
  const r = await run('/usr/bin/open', ['-a', path.join(xcode(), '..', '..'), projectFile(dir)]);
  if (r.code !== 0) throw new Error(`Xcode could not open the project. ${r.out.trim()}`);
}

let child = null;
let cancelled = false;
async function build({ dir, module: scheme, variant }, id, cache, log) {
  if (child) throw new Error('A build is already running.');
  const config = variant[0].toUpperCase() + variant.slice(1);
  if (!/^\w[\w .-]*$/.test(config)) throw new Error('Configuration should look like "Debug".');
  const out = path.join(cache, crypto.createHash('sha1').update(dir).digest('hex').slice(0, 12));
  const args = [...which(projectFile(dir)), '-scheme', scheme, '-configuration', config, '-destination', `platform=iOS Simulator,id=${id}`, '-derivedDataPath', out];
  log(`xcodebuild ${scheme} ${config}`, 'cmd');
  cancelled = false;
  let r;
  try {
    r = await tool('xcodebuild', [...args, '-quiet', 'build'], {
      cwd: dir, timeout: 0, detached: true, onSpawn: (c) => { child = c; },
      onLine: (l) => l.trim() && log(l, /error:|BUILD FAILED/.test(l) ? 'error' : /warning:/.test(l) ? 'warn' : ''),
    });
  } finally { child = null; }
  if (cancelled) throw new Error('Build cancelled.');
  if (r.code !== 0) throw new Error('Build failed. The log below has the reason.');
  const apps = ((await json('xcodebuild', [...args, '-showBuildSettings', '-json'], 180000)) || [])
    .filter((t) => t.buildSettings?.PRODUCT_TYPE === 'com.apple.product-type.application');
  const s = (apps.find((t) => t.target === scheme) || apps[0])?.buildSettings;
  if (!s) throw new Error('That scheme does not build an app. Pick another one.');
  return { app: path.join(s.TARGET_BUILD_DIR, s.FULL_PRODUCT_NAME), appId: s.PRODUCT_BUNDLE_IDENTIFIER, exe: s.EXECUTABLE_NAME };
}
function cancel() {
  if (!child) return;
  cancelled = true;
  process.kill(-child.pid);
}

/* ---- Running and the log ---- */
let readers = [];
// SIGKILL, because simctl passes gentler signals on to the app and would close it.
function stopLog() { for (const c of readers) c.kill('SIGKILL'); readers = []; }

async function launch(id, { appId, exe }, log) {
  stopLog();
  const name = String(exe).replace(/["\\]/g, '');
  const mine = [];
  const keep = (c) => { readers.push(c); mine.push(c); };
  tool('simctl', ['spawn', id, 'log', 'stream', '--style', 'compact', '--predicate', `process == "${name}" AND senderImagePath CONTAINS "${name}.app"`], {
    timeout: 0, onSpawn: keep,
    onLine: (l) => { if (/^\d{4}-/.test(l)) log(l, /^\S+ \S+ (E|F)\s/.test(l) ? 'error' : 'app'); },
  });
  let up;
  const opened = new Promise((ok) => { up = ok; });
  const began = Date.now();
  const app = tool('simctl', ['launch', '--console-pty', '--terminate-running-process', id, appId], {
    timeout: 0, onSpawn: keep,
    onLine: (l) => { if (l.startsWith(`${appId}: `)) up(true); else if (l.trim()) log(l, 'app'); },
  });
  app.then((r) => {
    up(r);
    if (!readers.includes(mine[1])) return; // replaced by a newer run, or stopped
    stopLog();
    log(Date.now() - began < 4000 ? 'The app closed right after opening.' : 'The app closed.', Date.now() - began < 4000 ? 'error' : 'warn');
  });
  const slow = setTimeout(up, 60000); // it may be open even if simctl never says so
  const r = await opened;
  clearTimeout(slow);
  if (r && r !== true) throw new Error(`Could not open the app. ${reason(r.out)}`);
}

module.exports = { supported, owns, xcode, info, downloadIos, create, list, glance, show, start, stop, remove, screenshot, preview, toggleDark, install, projectFile, schemes, edit, build, cancel, launch, stopLog, GET_XCODE };
