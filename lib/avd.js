'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
const TAG_NAMES = { default: 'Default Android System Image', google_apis: 'Google APIs', google_apis_playstore: 'Google Play' };

function home() {
  if (process.env.ANDROID_AVD_HOME) return process.env.ANDROID_AVD_HOME;
  const base = process.env.ANDROID_USER_HOME || path.join(os.homedir(), '.android');
  return path.join(base, 'avd');
}

function readIni(file) {
  const o = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) o[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return o;
}

const writeIni = (file, o) => fs.writeFileSync(file, Object.entries(o).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');

/** Every virtual device on this computer, including ones made in Android Studio. */
function list() {
  let files;
  try { files = fs.readdirSync(home()); } catch { return []; }
  const out = [];
  for (const f of files.filter((n) => n.endsWith('.ini'))) {
    try {
      const id = f.slice(0, -4);
      const dir = readIni(path.join(home(), f)).path || path.join(home(), `${id}.avd`);
      const c = readIni(path.join(dir, 'config.ini'));
      const parts = (c['image.sysdir.1'] || '').split(/[\\/]/).filter(Boolean);
      out.push({
        id, dir,
        name: c['avd.ini.displayname'] || id.replace(/_/g, ' '),
        api: (parts[1] || '').replace('android-', ''),
        tag: parts[2] || '',
        width: Number(c['hw.lcd.width']) || 1080,
        height: Number(c['hw.lcd.height']) || 1920,
        density: Number(c['hw.lcd.density']) || 420,
        ram: parseInt(c['hw.ramSize'], 10) || 0,
      });
    } catch { /* half-deleted device; ignore */ }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function create({ name, phone, image, ram, storage }) {
  const clean = String(name).replace(/[\r\n=]/g, ' ').trim().slice(0, 60);
  if (!clean) throw new Error('Give the device a name.');
  const base = clean.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '') || 'device';
  const taken = new Set(fs.existsSync(home()) ? fs.readdirSync(home()).map((f) => f.toLowerCase()) : []);
  let id = base;
  for (let i = 2; taken.has(`${id}.ini`.toLowerCase()) || taken.has(`${id}.avd`.toLowerCase()); i++) id = `${base}_${i}`;

  const { width, height, density } = phone;
  for (const [n, lo, hi] of [[width, 240, 4000], [height, 320, 4000], [density, 100, 800], [ram, 1024, 16384], [storage, 2, 128]]) {
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`Value ${n} must be between ${lo} and ${hi}.`);
  }
  const [, plat, tag, abi] = image.path.split(';');
  const dir = path.join(home(), `${id}.avd`);
  fs.mkdirSync(dir, { recursive: true });
  writeIni(path.join(dir, 'config.ini'), {
    'AvdId': id,
    'avd.ini.displayname': clean,
    'avd.ini.encoding': 'UTF-8',
    'PlayStore.enabled': image.kind === 'google_apis_playstore' ? 'yes' : 'no',
    'abi.type': abi,
    'hw.cpu.arch': abi === 'arm64-v8a' ? 'arm64' : 'x86_64',
    'hw.cpu.ncore': Math.max(2, Math.min(4, Math.floor(os.cpus().length / 2))),
    'hw.ramSize': ram,
    'vm.heapSize': 256,
    'disk.dataPartition.size': storage * 2 ** 30,
    'hw.lcd.width': width,
    'hw.lcd.height': height,
    'hw.lcd.density': density,
    'hw.initialOrientation': 'portrait',
    'hw.gpu.enabled': 'yes',
    'hw.gpu.mode': 'auto',
    'hw.keyboard': 'yes',
    'hw.mainKeys': 'no',
    'hw.dPad': 'no',
    'hw.trackBall': 'no',
    'hw.battery': 'yes',
    'hw.gps': 'yes',
    'hw.accelerometer': 'yes',
    'hw.gyroscope': 'yes',
    'hw.audioInput': 'yes',
    'hw.audioOutput': 'yes',
    'hw.camera.back': 'virtualscene',
    'hw.camera.front': 'emulated',
    'hw.sensors.orientation': 'yes',
    'hw.sensors.proximity': 'yes',
    'hw.sdCard': 'no',
    'runtime.network.latency': 'none',
    'runtime.network.speed': 'full',
    'fastboot.forceColdBoot': 'no',
    'fastboot.forceFastBoot': 'yes',
    'showDeviceFrame': 'no',
    'skin.dynamic': 'yes',
    'skin.name': `${width}x${height}`,
    'skin.path': '_no_skin',
    'image.sysdir.1': path.join('system-images', plat, tag, abi) + path.sep,
    'tag.id': tag,
    'tag.display': TAG_NAMES[image.kind] + (image.page16k ? ' 16 KB Page Size' : ''),
    'target': plat,
  });
  writeIni(path.join(home(), `${id}.ini`), {
    'avd.ini.encoding': 'UTF-8', path: dir, 'path.rel': `avd${path.sep}${id}.avd`, target: plat,
  });
  return id;
}

function find(id) {
  const a = ID_RE.test(id) && list().find((x) => x.id === id);
  if (!a) throw new Error('That device no longer exists.');
  return a;
}

/** Deletes only the device's own folder inside the AVD home. */
function remove(id) {
  find(id);
  fs.rmSync(path.join(home(), `${id}.avd`), { recursive: true, force: true, maxRetries: 5 });
  fs.rmSync(path.join(home(), `${id}.ini`), { force: true });
}

module.exports = { list, create, remove, find, home, readIni };
