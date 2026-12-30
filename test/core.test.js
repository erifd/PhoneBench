'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-'));
process.env.ANDROID_AVD_HOME = path.join(tmp, 'avd');
const { parseManifest, describe, saved } = require('../lib/catalog');
const bundled = require('../data/catalog.json');
const sdk = require('../lib/sdk');
const avd = require('../lib/avd');
const project = require('../lib/project');
const { host } = require('../lib/platform');
const linux = process.platform !== 'win32';
const WIN = { os: 'windows', arch: 'x64', abi: 'x86_64' };

const pkg = (p, extra = '', ch = 'channel-0') => `<remotePackage path="${p}"><type-details xsi:type="x"/><revision><major>9</major></revision>
<display-name>x</display-name><uses-license ref="android-sdk-license"/><dependencies><dependency path="emulator"><min-revision><major>37</major><minor>2</minor><micro>11</micro></min-revision></dependency></dependencies>
<channelRef ref="${ch}"/><archives>${extra}</archives></remotePackage>`;
const arc = (url, os_) => `<archive><complete><size>10</size><checksum type="sha1">${'a'.repeat(40)}</checksum><url>${url}</url></complete>${os_ ? `<host-os>${os_}</host-os>` : ''}</archive>`;

test('manifest: stable channel, Windows archive, minimum emulator', () => {
  const base = 'https://dl.google.com/android/repository/';
  const xml = `<r><channel id="channel-0">stable</channel><channel id="channel-3">canary</channel>
  ${pkg('system-images;android-37.0;google_apis;x86_64', arc('a.zip'))}${pkg('emulator', arc('l.zip', 'linux') + arc('w.zip', 'windows'))}${pkg('emulator', arc('c.zip', 'windows'), 'channel-3')}
  ${pkg('evil', arc('https://example.com/x.zip'))}</r>`;
  const l = parseManifest(xml, base, WIN);
  assert.deepEqual(l.map((p) => p.url), [`${base}a.zip`, `${base}w.zip`]);
  assert.deepEqual(parseManifest(xml, base, { os: 'macosx', arch: 'aarch64' }).map((p) => p.url), [`${base}a.zip`]);
  const d = describe(l[0], WIN);
  assert.equal(d.android, '17'); assert.equal(d.minEmulator, '37.2.11');
});

test('bundled catalog is complete', () => {
  assert.ok(bundled.images.length > 40);
  for (const h of [WIN, { os: 'macosx', arch: 'x64', abi: 'x86_64' }, { os: 'macosx', arch: 'aarch64', abi: 'arm64-v8a' }]) {
    const c = saved(h);
    assert.ok(c.images.length > 40 && c.images.every((i) => i.path.endsWith(h.abi)));
    for (const [n, t] of Object.entries(c.tools)) assert.ok(t.version && t.sha1 && t.url.includes(h.os === 'windows' ? 'win' : 'darwin'), n);
  }
  const mac = saved({ os: 'macosx', arch: 'aarch64', abi: 'arm64-v8a' });
  assert.match(mac.tools.emulator.url, /darwin_aarch64/);
  for (const i of bundled.images) { assert.match(i.sha1, /^[0-9a-f]{40}$/); assert.ok(bundled.licenses[i.license]); }
});

test('avd: create, avoid clashes, reject bad values, delete', () => {
  const pick = (h) => saved(h).images.find((i) => i.path.startsWith('system-images;android-35;google_apis_playstore;'));
  const image = pick(WIN);
  const phone = { width: 1080, height: 2424, density: 420 };
  const a = avd.create({ name: 'Pixel 11\nhw.x=1', phone, image, ram: 4096, storage: 8 });
  const b = avd.create({ name: 'Pixel 11\nhw.x=1', phone, image, ram: 4096, storage: 8 });
  assert.notEqual(a, b);
  const d = avd.find(a);
  assert.equal(d.api, '35'); assert.equal(d.width, 1080);
  assert.equal(avd.readIni(path.join(d.dir, 'config.ini'))['hw.x'], undefined);
  assert.throws(() => avd.create({ name: 'x', phone: { ...phone, width: 5 }, image, ram: 4096, storage: 8 }));
  assert.equal(avd.readIni(path.join(d.dir, 'config.ini'))['hw.cpu.arch'], 'x86_64');
  const arm = avd.create({ name: 'Mac phone', phone, image: pick({ os: 'macosx', arch: 'aarch64', abi: 'arm64-v8a' }), ram: 4096, storage: 8 });
  const ini = avd.readIni(path.join(avd.find(arm).dir, 'config.ini'));
  assert.equal(ini['hw.cpu.arch'], 'arm64'); assert.equal(ini['abi.type'], 'arm64-v8a');
  avd.remove(arm);
  assert.throws(() => avd.remove('../x'));
  avd.remove(a);
  assert.deepEqual(avd.list().map((x) => x.id), [b]);
});

test('install: resumes, verifies, unpacks, needs license', { skip: !linux }, async () => {
  const src = path.join(tmp, 'src'); fs.mkdirSync(path.join(src, 'x86_64'), { recursive: true });
  fs.writeFileSync(path.join(src, 'x86_64', 'system.img'), crypto.randomBytes(200000));
  execFileSync('zip', ['-qr', path.join(tmp, 'i.zip'), 'x86_64'], { cwd: src });
  const zip = fs.readFileSync(path.join(tmp, 'i.zip'));
  const ranges = [];
  const srv = http.createServer((q, r) => {
    const from = Number(q.headers.range?.match(/\d+/)?.[0] || 0); ranges.push(from);
    r.writeHead(from ? 206 : 200); r.end(zip.subarray(from));
  }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const root = path.join(tmp, 'sdk'); fs.mkdirSync(path.join(root, '.phonebench'), { recursive: true });
  const sha1 = crypto.createHash('sha1').update(zip).digest('hex');
  const p = { path: 'system-images;android-35;google_apis;x86_64', label: 'x', license: 'android-sdk-license', size: zip.length, sha1, url: `http://127.0.0.1:${srv.address().port}/` };
  await assert.rejects(sdk.install(root, p, () => {}), /License/);
  sdk.acceptLicense(root, p.license);
  fs.writeFileSync(path.join(root, '.phonebench', `${sha1}.zip.part`), zip.subarray(0, 1000));
  await sdk.install(root, p, () => {});
  assert.deepEqual(ranges, [1000]);
  assert.ok(sdk.imageInstalled(root, p));
  assert.deepEqual(fs.readdirSync(path.join(root, '.phonebench')), []);
  await assert.rejects(sdk.install(root, { ...p, sha1: 'b'.repeat(40) }, () => {}), /damaged/);
  assert.ok(sdk.imageInstalled(root, p));
  srv.close();
});

test('project: finds app modules in Kotlin and Groovy builds, picks the right APK', () => {
  const dir = path.join(tmp, 'My App'); const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  w('gradlew', ''); w('gradlew.bat', '');
  w('settings.gradle.kts', 'rootProject.name = "x"\ninclude(":app", ":lib")\n// include(":old")\ninclude(":feature:demo")');
  w('build.gradle.kts', 'plugins { \n alias(libs.plugins.android.application) apply false\n}');
  w('app/build.gradle.kts', 'plugins {\n alias(libs.plugins.android.application)\n}');
  w('lib/build.gradle.kts', 'plugins {\n alias(libs.plugins.android.library)\n}');
  w('feature/demo/build.gradle', "apply plugin: 'com.android.application'");
  assert.deepEqual(project.inspect(dir).modules, ['app', 'feature:demo']);
  w('app/build/outputs/apk/debug/output-metadata.json', JSON.stringify({ applicationId: 'com.x.debug', variantName: 'debug', elements: [{ filters: [{ filterType: 'ABI', value: 'arm64-v8a' }], outputFile: 'arm.apk' }, { filters: [{ filterType: 'ABI', value: 'x86_64' }], outputFile: 'x86.apk' }] }));
  const r = project.apkFor(path.join(dir, 'app'), 'debug');
  assert.equal(path.basename(r.apk), host.abi === 'x86_64' ? 'x86.apk' : 'arm.apk'); assert.equal(r.appId, 'com.x.debug');
  assert.throws(() => project.apkFor(path.join(dir, 'app'), 'release'), /no APK/);
});
