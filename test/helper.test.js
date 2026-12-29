'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

let calls = [];
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => {
    const body = b ? JSON.parse(b) : null; calls.push([q.url, body]);
    if (q.url === '/api/tags') return r.end(JSON.stringify({ models: [{ name: 'llava:latest' }, { name: 'llama3.2:latest' }, { name: 'nomic-embed-text:latest' }] }));
    if (body.think !== undefined) { r.writeHead(400); return r.end('{"error":"\\"llama3.2\\" does not support thinking"}'); }
    r.write('{"message":{"content":"Click "}}\n{"mess'); setTimeout(() => r.end('age":{"content":"Browse."}}\n{"done":true}\n'), 20);
  });
});

test('helper', async (t) => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  process.env.PHONEBENCH_OLLAMA = `http://127.0.0.1:${srv.address().port}`;
  const h = require('../lib/helper');
  await t.test('finds the right part of the guide', () => {
    const cases = {
      'How do I run my app?': /Build and run|Quick start/, 'How do I connect Android Studio?': /Connect Android Studio/, 'why is my phone slow': /slow/, 'my emulator is laggy': /slow/,
      'phonebench doesnt show up in android studio': /Android Studio/, 'how do i install the plugin': /Connect Android Studio/, 'add configuration is all it says': /missing in Android Studio/, 'how to use breakpoints': /Debugging/, 'which android version should i choose': /Which Android/, 'the build failed': /build failed/i,
      'take a screenshot': /More menu/, 'delete a phone': /More menu/, 'INSTALL_FAILED app wont install': /not install/, 'no java found': /Java/, 'is the ai free': /AI helper/, 'app crashes on launch': /crashes/, 'how much ram': /Memory/,
    };
    for (const [q, re] of Object.entries(cases)) assert.match(h.search(q)[0]?.title || '', re, q);
    assert.deepEqual(h.search('zzz qqq'), []);
  });
  await t.test('picks a text model and skips embedding models', async () => {
    const s = await h.status(); assert.equal(s.model, 'llama3.2:latest'); assert.equal(s.models.length, 2);
    assert.equal((await h.status('llava:latest')).model, 'llava:latest');
  });
  await t.test('streams split lines and retries without think', async () => {
    let out = ''; calls = [];
    await h.ask({ model: 'llama3.2:latest', question: 'add project', log: 'e: x' }, (s) => { out += s; });
    assert.equal(out, 'Click Browse.'); assert.equal(calls.length, 2);
    assert.match(calls[1][1].messages[0].content, /GUIDE[\s\S]*LOG\ne: x/);
    await assert.rejects(h.ask({ model: 'x y', question: 'a' }, () => {}), /model/);
  });
  srv.close(); srv.closeAllConnections();
});
