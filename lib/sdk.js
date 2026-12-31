'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { run, cmpVersion, renameRetry, isWin } = require('./util');
const { licenses } = require('./catalog');

const { isMac } = require('./platform');

const exe = isWin ? '.exe' : '';

function defaultRoot() {
  if (isMac) return path.join(os.homedir(), 'Library', 'Android', 'sdk');
  return isWin
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Android', 'Sdk')
    : path.join(os.homedir(), 'Android', 'Sdk');
}

function detectRoot(saved) {
  return [saved, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].find((p) => p && fs.existsSync(p)) || defaultRoot();
}

const paths = (root) => ({
  adb: path.join(root, 'platform-tools', `adb${exe}`),
  emulator: path.join(root, 'emulator', `emulator${exe}`),
});

const pkgDir = (root, pkgPath) => path.join(root, ...pkgPath.split(';'));

const env = (root) => ({ ...process.env, ANDROID_HOME: root, ANDROID_SDK_ROOT: root });

function installedVersion(dir) {
  try {
    return fs.readFileSync(path.join(dir, 'source.properties'), 'utf8').match(/^Pkg\.Revision\s*=\s*([\d.]+)/m)?.[1] || null;
  } catch { return null; }
}

function imageInstalled(root, img) {
  return fs.existsSync(path.join(pkgDir(root, img.path), 'system.img'));
}

/** What still has to be downloaded before `img` can run. */
function missing(root, catalog, img) {
  const p = paths(root);
  const list = [];
  const emuVer = installedVersion(path.join(root, 'emulator'));
  if (!fs.existsSync(p.emulator) || (img?.minEmulator && (!emuVer || cmpVersion(emuVer, img.minEmulator) < 0))) {
    list.push({ ...catalog.tools.emulator, path: 'emulator', label: 'Android Emulator' });
  }
  if (!fs.existsSync(p.adb)) list.push({ ...catalog.tools['platform-tools'], path: 'platform-tools', label: 'Platform tools' });
  if (img && !imageInstalled(root, img)) list.push({ ...img, label: `Android ${img.android} system image` });
  return list;
}

function licenseAccepted(root, id) {
  try {
    return fs.readFileSync(path.join(root, 'licenses', id), 'utf8').includes(licenses[id].hash);
  } catch { return false; }
}

function acceptLicense(root, id) {
  if (!licenses[id]) throw new Error('Unknown license');
  if (licenseAccepted(root, id)) return;
  fs.mkdirSync(path.join(root, 'licenses'), { recursive: true });
  fs.appendFileSync(path.join(root, 'licenses', id), `\n${licenses[id].hash}`);
}

/** Download with resume, then check the size and Google's SHA-1. */
async function download(pkg, file, onProgress, signal) {
  const part = `${file}.part`;
  let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  if (have > pkg.size) { fs.rmSync(part); have = 0; }
  if (have < pkg.size) {
    const r = await fetch(pkg.url, { signal, headers: have ? { Range: `bytes=${have}-` } : {} });
    if (!r.ok) throw new Error(`Download failed (${r.status}) for ${pkg.label}`);
    if (r.status !== 206) have = 0;
    const fh = await fs.promises.open(part, have ? 'a' : 'w');
    try {
      let last = 0;
      for await (const chunk of r.body) {
        await fh.writeFile(chunk);
        have += chunk.length;
        if (Date.now() - last > 200) { last = Date.now(); onProgress(have / pkg.size); }
      }
    } finally { await fh.close(); }
  }
  const hash = crypto.createHash('sha1');
  for await (const c of fs.createReadStream(part)) hash.update(c);
  if (hash.digest('hex') !== pkg.sha1) {
    fs.rmSync(part);
    throw new Error(`${pkg.label} was damaged in transit. Try again.`);
  }
  fs.renameSync(part, file);
}

async function install(root, pkg, onProgress, signal) {
  if (!licenseAccepted(root, pkg.license)) throw new Error('License not accepted');
  // The emulator refuses an SDK folder that has no "platforms" directory.
  fs.mkdirSync(path.join(root, 'platforms'), { recursive: true });
  // system-images can be a link to another drive. Unpack on the drive the files end up on.
  let base = root;
  const top = path.join(root, pkg.path.split(';')[0]);
  if (pkg.path.includes(';') && fs.existsSync(top) && fs.statSync(top).dev !== fs.statSync(root).dev) base = top;
  const tmp = path.join(base, '.phonebench');
  fs.mkdirSync(tmp, { recursive: true });
  const free = await fs.promises.statfs(base);
  const need = pkg.size * 5; // archive + unpacked image
  if (free.bavail * free.bsize < need) throw new Error(`Not enough disk space. ${pkg.label} needs about ${Math.ceil(need / 2 ** 30)} GB free.`);

  const zip = path.join(tmp, `${pkg.sha1}.zip`);
  if (!fs.existsSync(zip)) await download(pkg, zip, (f) => onProgress('Downloading', f), signal);
  onProgress('Unpacking', null);
  const out = path.join(tmp, pkg.sha1);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out);
  const r = isWin
    ? await run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', out], { timeout: 0 })
    : await run('unzip', ['-q', zip, '-d', out], { timeout: 0 });
  if (r.code !== 0) throw new Error(`Could not unpack ${pkg.label}: ${r.out.slice(-300)}`);
  signal?.throwIfAborted();
  const dirs = fs.readdirSync(out);
  const src = dirs.length === 1 ? path.join(out, dirs[0]) : out;
  const dest = pkgDir(root, pkg.path);
  const old = `${out}.old`;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const replacing = fs.existsSync(dest);
  if (replacing) {
    try { await renameRetry(dest, old); } catch {
      throw new Error(`${pkg.label} is in use. Close all emulators and Android Studio, then try again.`);
    }
  }
  try { await renameRetry(src, dest); } catch (e) {
    if (replacing) await renameRetry(old, dest);
    throw e;
  }
  for (const p of [zip, out, old]) fs.rmSync(p, { recursive: true, force: true, maxRetries: 5 });
}

/** null when hardware acceleration works, otherwise the emulator's explanation. */
async function accelProblem(root) {
  const p = paths(root);
  if (!fs.existsSync(p.emulator)) return null;
  const r = await run(p.emulator, ['-accel-check'], { env: env(root), timeout: 30000 });
  if (r.code === 0) return null;
  return r.out.split(/\r?\n/).filter((l) => l && !/^(accel:|\d+$|accel$)/.test(l.trim())).join(' ').trim() || 'No hypervisor found.';
}

module.exports = { detectRoot, paths, env, pkgDir, missing, imageInstalled, licenseAccepted, acceptLicense, install, installedVersion, accelProblem };
