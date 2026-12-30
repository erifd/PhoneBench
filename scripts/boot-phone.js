'use strict';
// Uses Phonebench's own code to download, create and start a phone. Run by the GitHub workflow.
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-'));
process.env.ANDROID_AVD_HOME = path.join(tmp, 'avd');
const { loadCatalog } = require('../lib/catalog');
const sdk = require('../lib/sdk');
const avd = require('../lib/avd');
const device = require('../lib/device');

(async () => {
  const root = path.join(tmp, 'sdk');
  const cat = await loadCatalog();
  const image = cat.images.find((i) => /android-30;google_apis;/.test(i.path));
  for (const p of sdk.missing(root, cat, image)) {
    console.log(`Getting ${p.label} (${Math.round(p.size / 2 ** 20)} MB)`);
    sdk.acceptLicense(root, p.license);
    await sdk.install(root, p, () => {});
  }
  console.log('Acceleration:', (await sdk.accelProblem(root)) || 'on');
  const id = avd.create({ name: 'CI phone', phone: { width: 1080, height: 2400, density: 420 }, image, ram: 2048, storage: 4 });
  const serial = await device.start(root, avd.find(id), {});
  const shot = await device.adb(root, ['-s', serial, 'exec-out', 'screencap', '-p'], { binary: true });
  fs.writeFileSync('phone.png', shot.out);
  console.log(`${serial} is ready.`);
  await device.stop(root, id);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
