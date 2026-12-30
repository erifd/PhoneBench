'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const xcode = require('../lib/xcode');

const make = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pbx-'));
  fs.cpSync(path.join(__dirname, '..', 'scripts', 'iphone-app'), dir, { recursive: true });
  return dir;
};

test('Xcode: adds the Phonebench scheme and keeps the normal ones', () => {
  const dir = make();
  const file = xcode.connect(dir, 'Hello');
  assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), ['Hello.xcscheme', 'Phonebench.xcscheme']);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /BlueprintIdentifier="A10000000000000000000006" BuildableName="Hello.app"/);
  assert.match(text, /PostActions[\s\S]*phonebench-xcode\.sh/); assert.doesNotMatch(text, /BuildableProductRunnable/);
  const normal = path.join(path.dirname(file), 'Hello.xcscheme');
  assert.match(fs.readFileSync(normal, 'utf8'), /BuildableProductRunnable/);
  fs.writeFileSync(normal, 'mine'); xcode.connect(dir, 'Hello');
  assert.equal(fs.readFileSync(normal, 'utf8'), 'mine');
  assert.throws(() => xcode.connect(os.tmpdir(), 'x'), /no Xcode project/);
});

test('Xcode: reads quoted names and skips targets that are not apps', () => {
  const t = (id, name, type) => `\t\t${id} /* x */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildPhases = (\n\t\t\t\tB1 /* a */,\n\t\t\t);\n\t\t\tname = ${name};\n\t\t\tproductReference = F${id} /* p */;\n\t\t\tproductType = "com.apple.product-type.${type}";\n\t\t};\n`;
  const text = `\t\tFA1 /* My App.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; path = "My App.app"; sourceTree = BUILT_PRODUCTS_DIR; };\n${t('A1', '"My \\"App\\""', 'application')}${t('A2', 'Tests', 'bundle.unit-test')}${t('A3', 'Two', 'application')}`;
  assert.deepEqual(xcode.appTargets(text), [{ id: 'A1', name: 'My "App"', product: 'My App.app' }, { id: 'A3', name: 'Two', product: 'Two.app' }]);
});

test('Xcode: the script opens Phonebench and hands over the app', { skip: process.platform === 'win32' }, async (t) => {
  const home = process.env.PHONEBENCH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "pb it's "));
  const { serve } = require('../lib/studio');
  let got;
  const job = new Promise((ok) => { got = ok; });
  const opened = path.join(home, "op'ened");
  const file = xcode.writeScript(home, ['/usr/bin/touch', opened]);
  const env = { ...process.env, TARGET_BUILD_DIR: '/tmp/a "b" \\c', FULL_PRODUCT_NAME: 'My App.app', PRODUCT_BUNDLE_IDENTIFIER: 'com.x', EXECUTABLE_NAME: 'My App', PLATFORM_NAME: 'iphonesimulator' };
  assert.equal(spawnSync(file, { env }).status, 0);
  // It was closed, so the script opens it. If not, show what the script did instead of waiting forever.
  for (let i = 0; !fs.existsSync(opened); i++) {
    if (i > 200) assert.fail(`Phonebench was not opened:\n${spawnSync('/bin/sh', ['-x', file, 'go'], { env, timeout: 5000, encoding: 'utf8' }).stderr}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  const srv = await serve(['x'], { xcode: async (j) => got(j) });
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  const slow = setTimeout(() => got('The script never called back'), 15000);
  assert.deepEqual(await job, { app: '/tmp/a "b" \\c/My App.app', appId: 'com.x', exe: 'My App', platform: 'iphonesimulator' });
  clearTimeout(slow);
});
