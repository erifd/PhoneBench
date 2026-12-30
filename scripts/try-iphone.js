'use strict';
// Uses Phonebench's own code to create an iPhone, then build and open a small app on it. Run by the GitHub workflow.
const os = require('os');
const path = require('path');
const ios = require('../lib/ios');

(async () => {
  const i = await ios.info();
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
  await ios.stop(id);
  await ios.remove(id);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
