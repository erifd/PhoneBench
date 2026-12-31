'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const debug = require('../lib/debug');
const { run } = require('../lib/util');
const { makeReport } = require('../lib/report');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbd-'));
const file = path.join(tmp, 'debug.log');
const read = () => { debug.flush(); return fs.readFileSync(file, 'utf8'); };
const node = (code, opts) => run(process.execPath, ['-e', code], opts);

test('debug: writes what ran and what it said, once per answer', async () => {
  await node('console.log("before")');
  debug.set(file);
  for (let i = 0; i < 3; i++) await node('console.log("same")');
  await node('console.error("bad"); process.exit(3)', { binary: true });
  await node('setInterval(()=>{},1000)', { timeout: 300 });
  await run(path.join(tmp, 'nothing here'), []);
  await node('process.stdout.write(Buffer.from([137,80,0,1]))', { binary: true });
  const t = read();
  assert.doesNotMatch(t, /before/);
  assert.equal(t.match(/\| same/g).length, 1);
  assert.match(t, /code 3 after \d+ ms\n {2}\| bad/);
  assert.match(t, /timed out/); assert.match(t, /ENOENT/); assert.match(t, /a picture or other data/);
  debug.set(null); debug.write('after');
  assert.match(fs.readFileSync(file, 'utf8'), /Debug logs off\n$/);
});

test('debug: hides the home folder, tokens and device ids', () => {
  const t = debug.clean(`${path.join(os.homedir(), 'x')} {"token":"abcdef1234567890"} x-phonebench-token: abcdef12\n  "crashReporterKey" : "AAAA",\nkept`);
  assert.ok(!t.includes(os.homedir()) && !/abcdef|AAAA/.test(t)); assert.match(t, /^~[\\/]x/); assert.match(t, /kept$/);
});

test('debug: the report has the computer, phones and logs, even with nothing installed', async () => {
  const avdHome = path.join(tmp, 'avd'); fs.mkdirSync(path.join(avdHome, 'P.avd'), { recursive: true });
  fs.writeFileSync(path.join(avdHome, 'P.avd', 'config.ini'), 'hw.ramSize=4096\n');
  debug.set(file); debug.write('hello from the log');
  const t = await makeReport({ version: '9.9.9', root: path.join(tmp, 'no sdk'), avdHome, java: null, xcode: null, settings: { debugFile: file } });
  debug.set(null);
  for (const re of [/Version 9\.9\.9/, /cores/, /Android files: .*\(missing\)/, /Not downloaded/, /hw\.ramSize=4096/, /hello from the log/]) assert.match(t, re);
});
