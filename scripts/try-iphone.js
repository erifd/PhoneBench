'use strict';
// Uses Phonebench's own code to create an iPhone, then build and open a small app on it. Run it on a Mac with Xcode.
const os = require('os');
const path = require('path');
const fs = require('fs');
const ios = require('../lib/ios');
const studio = require('../lib/studio');
const xcode = require('../lib/xcode');
const { run } = require('../lib/util');

(async () => {
  let i;
  for (let n = 0; n < 2 && i?.state !== 'ready'; n++) {
    const began = Date.now();
    i = await ios.info();
    console.log(`Xcode answered "${i.state}" after ${Math.round((Date.now() - began) / 1000)} s ${i.why || ''}`);
  }
  const type = i.types.find((t) => t.family === 'iPhone' && i.versions[0]?.types.includes(t.id));
  if (!type) throw new Error(`No iPhone available (${i.state})`);
  console.log(`${type.name}, iOS ${i.versions[0].version}, ${ios.xcode()}`);
  const id = await ios.create({ name: 'Test iPhone', type: type.id, version: i.versions[0].id });
  await ios.start(id);
  console.log((await ios.list([id])).find((d) => d.id === id));
  const dir = path.join(__dirname, 'iphone-app');
  const [module] = await ios.schemes(dir);
  let printed = false;
  const log = (t) => { console.log(t); if (/Hello from the test app/.test(t)) printed = true; };
  const app = await ios.build({ dir, module, variant: 'debug' }, id, path.join(os.tmpdir(), 'ios-builds'), log);
  await ios.install(id, app.app);
  await ios.launch(id, app, log);
  await new Promise((ok) => setTimeout(ok, 10000));
  await ios.screenshot(id, path.resolve('iphone.png'));
  await ios.toggleDark(id);
  if (!printed) throw new Error("The app's own output never reached the log");

  // The same app again, this time the way Xcode's Run button does it.
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  fs.cpSync(dir, copy, { recursive: true });
  xcode.connect(copy, module);
  const names = await ios.schemes(copy);
  if (!names.includes(module)) throw new Error(`The normal scheme is gone: ${names}`);
  let got;
  const handed = new Promise((ok) => { got = ok; });
  await studio.serve(['false'], { xcode: async (job) => got(job) });
  const r = await run('/usr/bin/xcrun', ['xcodebuild', '-project', path.join(copy, 'Hello.xcodeproj'), '-scheme', xcode.SCHEME, '-destination', `platform=iOS Simulator,id=${id}`, '-quiet', 'build'], { timeout: 0 });
  if (r.code !== 0) throw new Error(r.out);
  const job = await Promise.race([handed, new Promise((_, no) => { setTimeout(() => no(new Error('Xcode never called Phonebench')), 60000); })]);
  console.log('From Xcode:', job);
  if (job.platform !== 'iphonesimulator') throw new Error('Wrong platform');
  await ios.install(id, job.app);
  await ios.launch(id, job, log);
  await ios.stop(id);
  await ios.remove(id);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
