'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sdk = require('./lib/sdk');
const avd = require('./lib/avd');
const device = require('./lib/device');
const project = require('./lib/project');
const studio = require('./lib/studio');
const helper = require('./lib/helper');
const { loadCatalog, licenses } = require('./lib/catalog');
const { isWin, isMac } = require('./lib/platform');
const ios = require('./lib/ios');
const xcode = require('./lib/xcode');
const debug = require('./lib/debug');
const phones = require('./data/phones.json');

if (!app.requestSingleInstanceLock()) app.exit();

let win;
let catalog;
let installing = null;
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = {};
const same = (a, b) => path.relative(a, b) === '';
const save = (patch) => { Object.assign(settings, patch); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 1)); };
const root = () => sdk.detectRoot(settings.sdk);
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const log = (text, level = '') => { debug.write(`LOG ${level ? `(${level}) ` : ''}${text}`); send('log', { text, level }); };
const debugFile = () => path.join(app.getPath('userData'), 'debug.log');
const getCatalog = () => (catalog ??= loadCatalog());

async function image(p) {
  const img = (await getCatalog()).images.find((i) => i.path === p);
  if (!img) throw new Error('That Android version is not available.');
  return img;
}

/** A project folder's details. iPhone projects are read by Xcode once, when they are added. */
const isIos = (dir) => ios.supported && !!ios.projectFile(dir) && !['settings.gradle', 'settings.gradle.kts'].some((f) => fs.existsSync(path.join(dir, f)));
const details = (dir) => (isIos(dir) ? { dir, name: path.basename(dir), modules: settings.schemes?.[dir] || [], ios: true } : project.inspect(dir));

/** How to start this copy of Phonebench again. */
const command = () => (app.isPackaged ? [process.env.PORTABLE_EXECUTABLE_FILE || process.execPath] : [process.execPath, app.getAppPath()]);

/** Start a device if needed and wait until it can take apps. */
async function ready(d) {
  const r = root();
  if (!(await device.running(r))[d.id]) await api.start({ id: d.id });
  for (let i = 0; i < 300; i++) {
    const now = (await device.running(r))[d.id];
    if (now?.state === 'ready') return now.serial;
    if (!now) throw new Error(`${d.name} was closed.`);
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  throw new Error(`${d.name} did not finish booting.`);
}

async function open(d, serial, apk, appId, say) {
  const r = root();
  say(`Installing ${path.basename(apk)} on ${d.name}`, 'cmd');
  await device.installApk(r, serial, apk);
  await device.launch(r, serial, appId);
  say(`${appId} is running on ${d.name}`, 'good');
  device.followLog(r, serial, appId, log).catch((e) => log(e.message, 'error'));
}

/** A run that Android Studio has already built. */
async function runFromStudio({ dir, module, variant, device: wanted }, reply) {
  let known = (settings.projects || []).find((p) => same(p, String(dir)));
  if (!known) {
    known = project.inspect(path.resolve(String(dir))).dir; // throws unless it is an Android project
    save({ projects: [known, ...(settings.projects || [])].slice(0, 10) });
    send('projects');
  }
  if (!project.inspect(known).modules.includes(module)) throw new Error('Unknown module.');
  const all = avd.list();
  const live = await device.running(root());
  if (wanted && !all.some((x) => x.id === wanted)) throw new Error('The phone chosen in this run configuration no longer exists. Pick another one in Edit Configurations.');
  const d = all.find((x) => x.id === (wanted || settings.device)) || all.find((x) => live[x.id]) || all[0];
  if (!d) throw new Error('Phonebench has no devices yet. Click New device there, then run again.');
  const say = (t, level) => { log(t, level); reply(t); };
  const { apk, appId } = project.apkFor(path.join(known, ...module.split(':')), variant);
  if (!live[d.id]) reply(`Starting ${d.name}`);
  await open(d, await ready(d), apk, appId, say);
}

async function runOnIphone(id, { dir, module, variant }) {
  if (!details(dir).modules.includes(module)) throw new Error('Unknown scheme.');
  const phone = (await ios.list([id])).find((d) => d.id === id);
  if (!phone) throw new Error('That phone no longer exists.');
  const boot = phone.state === 'ready' ? ios.show(id) : api.start({ id });
  boot.catch(() => {});
  const built = await ios.build({ dir, module, variant }, id, path.join(app.getPath('userData'), 'ios-builds'), log);
  await boot;
  await openOnIphone(phone, built);
}

async function openOnIphone(phone, built) {
  const { id } = phone;
  log(`Installing ${path.basename(built.app)} on ${phone.name}`, 'cmd');
  await ios.install(id, built.app);
  await ios.launch(id, built, log);
  log(`${built.appId} is running on ${phone.name}`, 'good');
}

/** An app that Xcode has just built with the Phonebench scheme. */
async function runFromXcode({ app: built, appId, exe, platform }) {
  try {
    if (!ios.supported) throw new Error('iPhones only run on a Mac.');
    if (platform !== 'iphonesimulator') throw new Error('Xcode built this for a real device. Pick any iPhone simulator next to the Phonebench scheme, then run again.');
    if (![built, appId, exe].every((x) => x && typeof x === 'string') || !/^[\w.-]+$/.test(appId) || !/^\/.+\.app$/.test(built)) throw new Error('Xcode did not say which app it built.');
    const all = await ios.list(settings.iphones);
    const phone = all.find((d) => d.id === settings.device) || all.find((d) => d.state === 'ready') || all[0];
    if (!phone) throw new Error('Make an iPhone first: click New device and choose iPhone or iPad. Then run again in Xcode.');
    api.select(phone.id);
    send('selected', phone.id);
    if (phone.state === 'ready') await ios.show(phone.id); else await api.start({ id: phone.id });
    await openOnIphone(phone, { app: built, appId, exe });
  } catch (e) {
    // Xcode has nowhere to show this, so bring Phonebench forward.
    log(e.message, 'error');
    win?.show();
    throw e;
  }
}

async function iphoneAction(id, name) {
  if (name === 'dark') await ios.toggleDark(id);
  else if (name === 'shot') {
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), `iPhone-${Date.now()}.png`), filters: [{ name: 'PNG image', extensions: ['png'] }] });
    if (filePath) { await ios.screenshot(id, filePath); log(`Saved ${filePath}`, 'good'); }
  } else if (name === 'app') {
    const { filePaths } = await dialog.showOpenDialog(win, { filters: [{ name: 'iPhone app', extensions: ['app'] }] });
    if (filePaths[0]) {
      log(`Installing ${path.basename(filePaths[0])}`, 'cmd');
      await ios.install(id, filePaths[0]);
      log('Installed. Open it from the Home Screen.', 'good');
    }
  } else throw new Error('Unknown action');
}

/** What the Android Studio plugin can see and do. */
let studioSeen = 0;
const forStudio = {
  run: runFromStudio,
  xcode: runFromXcode,
  seen() { if (Date.now() - studioSeen > 15000) send('studio', true); studioSeen = Date.now(); },
  async status() {
    const live = await device.running(root());
    const cat = await getCatalog();
    const label = (d) => cat.images.find((i) => parseInt(i.api, 10) === parseInt(d.api, 10))?.android || d.api;
    const phonesNow = avd.list().map((d) => ({ id: d.id, name: d.name, android: label(d), state: live[d.id]?.state || 'off', serial: live[d.id]?.serial || '' }));
    const selected = phonesNow.some((d) => d.id === settings.device) ? settings.device : phonesNow[0]?.id || '';
    return { phones: phonesNow, selected, projects: (settings.projects || []).filter((p) => !isIos(p)) };
  },
  async screen(id) {
    const live = (await device.running(root()))[avd.find(id).id];
    if (live?.state !== 'ready') return Buffer.alloc(0);
    const r = await device.adb(root(), ['-s', live.serial, 'exec-out', 'screencap', '-p'], { binary: true, timeout: 8000 });
    return r.code === 0 ? r.out : Buffer.alloc(0);
  },
  start(id) { avd.find(id); api.start({ id }).catch((e) => log(e.message, 'error')); }, // booting takes minutes, so don't wait
  stop: (id) => device.stop(root(), avd.find(id).id),
  select(id) { avd.find(id); save({ device: id }); send('selected', id); },
  show() { win.show(); if (win.isMinimized()) win.restore(); win.focus(); },
};
function pluginFile() {
  const name = 'phonebench-studio.jar';
  if (!app.isPackaged) return path.join(__dirname, 'studio-plugin', name);
  // The standalone exe unpacks to a temporary folder, so keep a copy somewhere that stays.
  const file = path.join(studio.home(), name);
  fs.mkdirSync(studio.home(), { recursive: true });
  try { fs.copyFileSync(path.join(process.resourcesPath, 'studio-plugin', name), file); } catch (e) { if (!fs.existsSync(file)) throw e; }
  return file;
}

const api = {
  async init() {
    const known = [];
    for (const dir of settings.projects || []) {
      try { known.push(details(dir)); } catch { /* moved or deleted */ }
    }
    return { root: root(), java: project.findJava(settings.java), phones, projects: known, last: settings.last || {}, device: settings.device, shortcut: isWin, debug: debug.isOn(), mac: isMac, ios: ios.supported };
  },
  async catalog() {
    const c = await getCatalog();
    if (!c.live) catalog = null; // try the live index again next time
    return { live: c.live, asOf: c.asOf, images: c.images.map((i) => ({ ...i, installed: sdk.imageInstalled(root(), i) })) };
  },
  async devices() {
    const live = await device.running(root());
    return [...avd.list().map((d) => ({ ...d, ...(live[d.id] || { state: 'off' }) })), ...await ios.glance(settings.iphones)];
  },
  async plan(imagePath) {
    const list = sdk.missing(root(), await getCatalog(), await image(imagePath));
    const ids = [...new Set(list.map((p) => p.license))].filter((l) => !sdk.licenseAccepted(root(), l));
    return { bytes: list.reduce((n, p) => n + p.size, 0), items: list.map((p) => p.label), licenses: ids.map((id) => ({ id, text: licenses[id].text })) };
  },
  async create({ name, phone, imagePath, ram, storage, accepted }) {
    if (installing) throw new Error('A download is already running.');
    const img = await image(imagePath);
    const r = root();
    fs.mkdirSync(r, { recursive: true });
    for (const id of accepted) sdk.acceptLicense(r, id);
    const list = sdk.missing(r, await getCatalog(), img);
    installing = new AbortController();
    try {
      for (const [i, p] of list.entries()) {
        await sdk.install(r, p, (stage, frac) => send('progress', { stage, frac, label: p.label, size: p.size, step: i + 1, steps: list.length }), installing.signal);
      }
    } catch (e) {
      throw installing.signal.aborted ? new Error('Download paused. Create the device again to pick up where it stopped.') : e;
    } finally { installing = null; }
    return avd.create({ name, phone, image: img, ram, storage });
  },
  iosInfo: () => ios.info(),
  getXcode: () => shell.openExternal(ios.GET_XCODE),
  async createIphone({ name, type, version }) {
    if (installing) throw new Error('A download is already running.');
    if (!version) {
      installing = new AbortController();
      try { await ios.downloadIos((frac) => send('progress', { stage: 'Downloading', label: 'iOS from Apple', frac }), installing.signal); } catch (e) {
        throw installing.signal.aborted ? new Error('Download stopped.') : e;
      } finally { installing = null; }
    }
    const id = await ios.create({ name, type, version });
    save({ iphones: [...(settings.iphones || []), id] });
    return id;
  },
  cancelInstall() { installing?.abort(); },
  accel: () => sdk.accelProblem(root()),
  async start({ id, wipe, cold }) {
    if (ios.owns(id)) {
      log('Starting the phone', 'cmd');
      await ios.start(id, { wipe });
      return log('The phone is ready.', 'good');
    }
    const d = avd.find(id);
    // Virtual devices are often made on another computer and moved, or their Android version was removed.
    if (!fs.existsSync(sdk.paths(root()).emulator)) throw new Error('The emulator is not installed yet. Create a device here to download it.');
    if (d.tag) {
      const img = avd.readIni(path.join(d.dir, 'config.ini'))['image.sysdir.1'];
      if (!fs.existsSync(path.join(root(), img))) throw new Error(`The Android ${d.api} system image is missing. Create a new device with that version to download it again.`);
    }
    log(`Starting ${d.name}`, 'cmd');
    await device.start(root(), d, { wipe, cold }, log);
    log(`${d.name} is ready.`, 'good');
  },
  stop: (id) => (ios.owns(id) ? ios.stop(id) : device.stop(root(), id)),
  async remove(id) {
    if (ios.owns(id)) {
      await ios.remove(id);
      return save({ iphones: (settings.iphones || []).filter((x) => x !== id) });
    }
    avd.find(id);
    if ((await device.running(root()))[id]) throw new Error('Stop the device first.');
    avd.remove(id);
  },
  async action({ id, name }) {
    if (ios.owns(id)) return iphoneAction(id, name);
    const r = root();
    const s = await device.serialFor(r, id);
    if (name === 'rotate') await device.adb(r, ['-s', s, 'emu', 'rotate']);
    else if (name === 'dark') {
      const now = await device.adb(r, ['-s', s, 'shell', 'cmd', 'uimode', 'night']);
      await device.adb(r, ['-s', s, 'shell', 'cmd', 'uimode', 'night', /yes/.test(now.out) ? 'no' : 'yes']);
    } else if (name === 'shot') {
      const shot = await device.adb(r, ['-s', s, 'exec-out', 'screencap', '-p'], { binary: true });
      const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), `${id}-${Date.now()}.png`), filters: [{ name: 'PNG image', extensions: ['png'] }] });
      if (filePath) { fs.writeFileSync(filePath, shot.out); log(`Saved ${filePath}`, 'good'); }
    } else if (name === 'apk') {
      const { filePaths } = await dialog.showOpenDialog(win, { filters: [{ name: 'Android app', extensions: ['apk'] }] });
      if (filePaths[0]) {
        log(`Installing ${path.basename(filePaths[0])}`, 'cmd');
        await device.installApk(r, s, filePaths[0]);
        log('Installed. Open it from the app list on the device.', 'good');
      }
    } else throw new Error('Unknown action');
  },
  async screen(serial) {
    if (ios.owns(serial)) return ios.preview(serial);
    if (!/^emulator-\d+$/.test(serial)) return null;
    const r = await device.adb(root(), ['-s', serial, 'exec-out', 'screencap', '-p'], { binary: true, timeout: 8000 });
    return r.code === 0 && r.out.length > 100 ? `data:image/png;base64,${r.out.toString('base64')}` : null;
  },
  async pickProject() {
    const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: ios.supported ? 'Choose an Android Studio or Xcode project' : 'Choose an Android Studio project' });
    if (!filePaths[0]) return null;
    // On a Mac someone may pick the Xcode project itself, not the folder it is in.
    const dir = /\.(xcodeproj|xcworkspace)$/.test(filePaths[0]) ? path.dirname(filePaths[0]) : filePaths[0];
    if (isIos(dir)) save({ schemes: { ...settings.schemes, [dir]: await ios.schemes(dir) } });
    const info = details(dir);
    // Share Android Studio's SDK unless Phonebench is already set up elsewhere.
    const theirs = project.sdkDir(info.dir);
    if (theirs && !settings.sdk && !fs.existsSync(sdk.paths(root()).emulator)) save({ sdk: theirs });
    save({ projects: [info.dir, ...(settings.projects || []).filter((p) => p !== info.dir)].slice(0, 10) });
    return info;
  },
  async runApp({ id, dir, module, variant }) {
    if (!(settings.projects || []).includes(dir)) throw new Error('Choose the project again.');
    save({ last: { dir, module, variant } });
    if (isIos(dir) !== ios.owns(id)) throw new Error(isIos(dir) ? 'This is an iPhone app. Select an iPhone or iPad first.' : 'This is an Android app. Select an Android phone first.');
    if (ios.owns(id)) return runOnIphone(id, { dir, module, variant });
    const r = root();
    const d = avd.find(id);
    // Build and boot at the same time; most of the wait overlaps.
    const boot = ready(d);
    boot.catch(() => {});
    const { apk, appId } = await project.build(r, { dir, module, variant }, settings.java, log);
    await open(d, await boot, apk, appId, log);
  },
  select(id) { save({ device: id }); },
  connectStudio({ dir, module, variant }) {
    if (!(settings.projects || []).includes(dir)) throw new Error('Choose the project again.');
    if (!project.inspect(dir).modules.includes(module)) throw new Error('Unknown module.');
    save({ last: { dir, module, variant } });
    studio.connect({ dir, module, variant });
    log(`Added "Phonebench" to the run menu of ${path.basename(dir)}. In Android Studio, pick it next to the green Run button.`, 'good');
  },
  connectXcode({ dir, module }) {
    if (!(settings.projects || []).includes(dir) || !isIos(dir)) throw new Error('Choose the project again.');
    xcode.connect(dir, module);
    log(`Added the Phonebench scheme to ${path.basename(dir)}.`, 'good');
  },
  editApp(dir) {
    if (!(settings.projects || []).includes(dir)) throw new Error('Choose the project again.');
    return ios.edit(dir);
  },
  studioState: () => ({ connected: Date.now() - studioSeen < 15000, file: pluginFile() }),
  showPlugin: () => shell.showItemInFolder(pluginFile()),
  shortcut() {
    const [target, ...args] = command();
    const ok = shell.writeShortcutLink(path.join(app.getPath('desktop'), 'Phonebench.lnk'), {
      target, args: args.map((a) => `"${a}"`).join(' '), icon: app.isPackaged ? target : path.join(__dirname, 'ui', 'icon.ico'), iconIndex: 0, description: 'Android phones on your PC',
    });
    if (!ok) throw new Error('Windows did not allow the shortcut.');
  },
  setDebug(on) {
    save({ debug: !!on });
    if (!!on !== debug.isOn()) debug.set(on ? debugFile() : null);
    log(on ? 'Debug logs are on. Start the phone again, then save the report in Settings.' : 'Debug logs are off.', 'good');
  },
  async saveReport() {
    const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `Phonebench-debug-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (!filePath) return false;
    const { makeReport } = require('./lib/report');
    fs.writeFileSync(filePath, await makeReport({ version: app.getVersion(), root: root(), avdHome: avd.home(), java: project.findJava(settings.java), xcode: ios.xcode(), settings: { ...settings, debugFile: debugFile() } }));
    log(`Saved ${filePath}`, 'good');
    shell.showItemInFolder(filePath);
    return true;
  },
  cancelBuild: () => { project.cancel(); ios.cancel(); },
  async pickFolder(which) {
    const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    const dir = filePaths[0];
    if (!dir) return null;
    if (which === 'java') {
      const home = project.javaHome(dir);
      if (!home) throw new Error('That folder has no bin/java in it. Choose the JDK folder itself.');
      save({ java: home });
    } else if (which === 'sdk') save({ sdk: dir });
    return dir;
  },
  helpStatus: () => helper.status(settings.model),
  helpModel(name) { save({ model: String(name) }); },
  helpGuide: (question) => (question ? helper.search(String(question), 1) : helper.sections),
  helpAsk: (q) => helper.ask(q, (text) => send('ai', { id: q.id, text })),
  helpStop: () => helper.stop(),
  helpSetup: () => helper.setup((p) => send('ai', { setup: p })),
  helpSite: () => shell.openExternal('https://ollama.com/download'),
  help: () => shell.openExternal('https://developer.android.com/studio/run/emulator-acceleration'),
};

for (const [name, fn] of Object.entries(api)) {
  ipcMain.handle(name, async (e, arg) => {
    if (e.senderFrame !== win.webContents.mainFrame) return { error: 'Blocked' };
    // What people ask the AI stays out of the log, and so do the checks that run all the time.
    if (debug.isOn() && !/^(help|devices$|screen$|studioState$)/.test(name)) debug.write(`ASKED ${name} ${arg === undefined ? '' : JSON.stringify(arg)}`);
    try { return { value: await fn(arg) }; } catch (err) { debug.write(`FAILED ${name}: ${err.stack}`); return { error: err.message }; }
  });
}

/** For the GitHub builds: open, check that everything loaded, save a picture and close. */
function selfCheck(picture) {
  const fail = (why) => { console.error(`Self-check failed: ${why}`); app.exit(1); };
  setTimeout(() => fail('timed out'), 90000);
  win.webContents.on('console-message', (e) => { if (e.level === 'error') fail(e.message); });
  win.webContents.on('render-process-gone', (_, d) => fail(d.reason));
  win.webContents.once('did-finish-load', async () => {
    try {
      const got = await win.webContents.executeJavaScript("(async () => { await document.fonts.ready; const i = await bench.init(); const c = await bench.catalog(); await bench.devices(); return { sdk: i.root, java: i.java, live: c.live, versions: c.images.length, kind: c.images[0].path.split(';').pop() }; })()");
      if (!got.versions) throw new Error('no Android versions');
      if (!fs.existsSync(pluginFile())) throw new Error('the Android Studio plugin is missing');
      await new Promise((ok) => setTimeout(ok, 4000));
      fs.writeFileSync(picture, (await win.webContents.capturePage()).toPNG());
      console.log(`Self-check passed on ${process.platform} ${process.arch}: ${JSON.stringify(got)}`);
      app.exit(0);
    } catch (e) { fail(e.message); }
  });
}

/**
 * macOS runs an app opened straight from the download at a temporary address, so Android
 * Studio couldn't find it again. Living in Applications fixes that. True if the app moved.
 */
function offerMove() {
  if (app.isInApplicationsFolder()) return false;
  const yes = dialog.showMessageBoxSync({ type: 'question', message: 'Move Phonebench to Applications?', detail: 'Android Studio can only open it from there.', buttons: ['Move', 'Not now'], defaultId: 0, cancelId: 1 });
  if (yes !== 0) return false;
  try { return app.moveToApplicationsFolder(); } catch (e) {
    dialog.showErrorBox('Phonebench could not be moved', `Drag it to Applications yourself. ${e.message}`);
    return false;
  }
}

app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
app.whenReady().then(() => {
  try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { settings = {}; }
  if (settings.debug) debug.set(debugFile());
  debug.write(`Phonebench ${app.getVersion()} opened, ${process.platform} ${process.arch}, ${os.release()}`);
  process.on('uncaughtExceptionMonitor', (e) => { debug.write(`CRASHED ${e.stack}`); debug.flush(); });
  // Mac apps need a menu for Cmd+Q, Cmd+C and Cmd+V to work. Windows doesn't.
  Menu.setApplicationMenu(isMac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  if (isMac && app.isPackaged && !process.env.PHONEBENCH_CI && offerMove()) return;
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 1040, minHeight: 620, title: 'Phonebench', backgroundColor: '#28605a',
    icon: path.join(__dirname, 'ui', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') debug.write(`WINDOW ${e.message} (${e.sourceId}:${e.lineNumber})`); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  studio.serve(command(), forStudio).catch((e) => log(`Android Studio can't connect: ${e.message}`, 'error'));
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  if (process.env.PHONEBENCH_CI) selfCheck(process.env.PHONEBENCH_CI);
});
app.on('window-all-closed', () => app.quit());
// Running phones stay open on purpose, so Android Studio can keep using them.
app.on('will-quit', () => { installing?.abort(); project.cancel(); device.stopLog(); ios.cancel(); ios.stopLog(); helper.close(); debug.set(null); });
