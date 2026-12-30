'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('iPhones', { skip: process.platform === 'win32' }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbi-'));
  // Copied, because Git on Windows doesn't keep the mark that makes a file runnable.
  process.env.PHONEBENCH_XCODE = path.join(tmp, 'xcode');
  fs.cpSync(path.join(__dirname, 'fake-xcode'), process.env.PHONEBENCH_XCODE, { recursive: true });
  for (const n of ['simctl', 'xcodebuild']) fs.chmodSync(path.join(tmp, 'xcode', 'usr', 'bin', n), 0o755);
  process.env.FAKE_SIM = path.join(tmp, 'sim.json');
  process.env.FAKE_APP = tmp;
  for (const d of ['Hello.app', 'Phone.app', 'My App/Hello.xcodeproj']) fs.mkdirSync(path.join(tmp, d), { recursive: true });
  for (const d of ['Hello.app', 'Phone.app']) fs.writeFileSync(path.join(tmp, d, 'Info.plist'), '');
  const ios = require('../lib/ios');
  const dir = path.join(tmp, 'My App');
  const calls = () => fs.readFileSync(`${process.env.FAKE_SIM}.log`, 'utf8');
  let id;
  await t.test('lists models and versions, newest first', async () => {
    const i = await ios.info();
    assert.equal(i.state, 'ready');
    assert.deepEqual(i.types.map((x) => x.name), ['iPad Air', 'iPhone 17', 'iPhone 16']);
    assert.deepEqual(i.versions.map((x) => x.version), ['26.2', '18.0']);
  });
  await t.test('creates, starts, stops and only shows its own or running phones', async () => {
    await assert.rejects(ios.create({ name: 'x', type: 'T.iPhone-17', version: 'com.apple.CoreSimulator.SimRuntime.iOS-18-0' }), /go together/);
    id = await ios.create({ name: '--set\nMine', type: 'T.iPhone-17', version: '' });
    assert.ok(ios.owns(id)); assert.ok(!ios.owns('Pixel_9'));
    const [d] = await ios.list([id]);
    assert.equal(d.name, 'set Mine'); assert.equal(d.api, '26.2'); assert.equal(d.state, 'off');
    const boot = ios.start(id);
    while ((await ios.list([id]))[0].state === 'off');
    assert.equal((await ios.list([id]))[0].state, 'booting');
    await boot; await ios.start(id);
    assert.equal((await ios.list([]))[0].state, 'ready');
    await ios.toggleDark(id); await ios.toggleDark(id);
    assert.match(calls(), /appearance dark[\s\S]*appearance light/);
    assert.match(await ios.preview(id), /^data:image\/jpeg;base64,\w/);
  });
  await t.test('builds, installs, opens and reads the log', async () => {
    assert.equal(ios.projectFile(tmp), null);
    assert.deepEqual(await ios.schemes(dir), ['Hello', 'Extras']);
    const lines = []; const log = (text, level) => lines.push([level, text]);
    const app = await ios.build({ dir, module: 'Hello', variant: 'debug' }, id, tmp, log);
    assert.deepEqual(app, { app: path.join(tmp, 'Hello.app'), appId: 'com.x.hello', exe: 'Hello' });
    await ios.install(id, app.app);
    await ios.launch(id, app, log);
    while (lines.length < 5) await new Promise((r) => setTimeout(r, 20));
    const has = (level, re) => assert.ok(lines.some(([l, x]) => l === level && re.test(x)), `${level} ${re}`);
    has('warn', /unused/); has('app', /printed by the app/); has('error', /it broke/); has('app', /hello log/);
    assert.ok(!lines.some(([, x]) => /Filtering/.test(x)));
    ios.stopLog();
    await assert.rejects(ios.launch(id, { ...app, appId: 'missing' }, log), /Could not open the app\. not found/);
    await assert.rejects(ios.build({ dir, module: 'Extras', variant: 'Debug' }, id, tmp, log), /Build failed/);
    has('error', /cannot find foo/);
    await assert.rejects(ios.install(id, path.join(tmp, 'Phone.app')), /real iPhone/);
    await assert.rejects(ios.install(id, tmp), /Info\.plist/);
  });
  await t.test('says why Xcode refused, and never holds up the window', async () => {
    process.env.FAKE_BROKEN = '1';
    const i = await ios.info(); delete process.env.FAKE_BROKEN;
    assert.equal(i.state, 'setup'); assert.match(i.why, /license/);
    assert.equal((await ios.glance([id])).length, 1);
    process.env.FAKE_SLOW = '4500';
    const began = Date.now(); const both = [ios.glance([id]), ios.glance([id])]; delete process.env.FAKE_SLOW;
    for (const l of await Promise.all(both)) assert.equal(l[0].id, id); // the last list it knew
    assert.ok(Date.now() - began < 4000);
  });
  await t.test('gets iOS when there is none, and deletes phones', async () => {
    const db = JSON.parse(fs.readFileSync(process.env.FAKE_SIM)); db.runtimes = false; fs.writeFileSync(process.env.FAKE_SIM, JSON.stringify(db));
    const none = await ios.info(); assert.equal(none.versions.length, 0); assert.ok(none.types.length);
    const seen = []; await ios.downloadIos((f) => seen.push(f), new AbortController().signal);
    assert.deepEqual(seen, [null, 0.125]); assert.equal((await ios.info()).versions.length, 2);
    await ios.stop(id); await ios.remove(id);
    assert.deepEqual(await ios.list([id]), []);
  });
});
