'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

test('AI setup', async (t) => {
  const data = Buffer.alloc(300000, 7);
  let up = false; let models = []; const got = [];
  const srv = http.createServer((q, r) => {
    got.push([q.url, q.headers.range]);
    if (q.url === '/latest') return r.writeHead(302, { location: '/releases/download/v1.2.3/OllamaSetup.exe' }).end();
    if (q.url.startsWith('/releases/')) {
      const from = Number(q.headers.range?.match(/\d+/)?.[0] || 0);
      if (from >= data.length) return r.writeHead(416).end();
      return r.writeHead(from ? 206 : 200, { 'content-length': data.length - from }).end(data.subarray(from));
    }
    if (!up) return r.writeHead(503).end();
    if (q.url === '/api/tags') return r.end(JSON.stringify({ models }));
    models = [{ name: 'llama3.2:3b' }];
    return r.end('{"status":"pulling","total":1000}\n{"status":"pulling","total":2000000000,"completed":5}\n{"status":"success"}\n');
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${srv.address().port}`;
  process.env.PHONEBENCH_OLLAMA = at; process.env.PATH = '';
  const h = require('../lib/helper');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pba-'));
  await t.test('resumes a partial installer download', async () => {
    fs.writeFileSync(path.join(dir, 'setup-v1.2.3.exe.part'), data.subarray(0, 1000));
    const f = await h.download(`${at}/latest`, dir, () => {}, undefined);
    assert.equal(path.basename(f), 'setup-v1.2.3.exe'); assert.ok(fs.readFileSync(f).equals(data)); assert.equal(got.at(-1)[1], 'bytes=1000-');
  });
  await t.test('only accepts a valid signature from Ollama', () => {
    const who = 'CN=Ollama Inc., O=Ollama Inc., L=Toronto, S=Ontario, C=CA, SERIALNUMBER=2713355';
    assert.ok(h.signedByOllama(`Valid\r\n${who}\r\n`));
    for (const bad of [`HashMismatch\r\n${who}`, 'NotSigned', '', 'Valid', 'Valid\r\nCN=Ollama Inc., O=Someone Else, C=US', 'Valid\r\nCN=x, O=Not Ollama Inc., C=US']) assert.ok(!h.signedByOllama(bad), bad);
  });
  await t.test('installs Ollama first, then Llama, and does nothing when both are there', async () => {
    const steps = []; let installs = 0;
    const install = async () => { installs++; up = true; };
    assert.equal(await h.setup((p) => steps.push(`${p.step} ${p.text}`), { install }), true);
    assert.deepEqual([...new Set(steps)], ['1 Starting Ollama', '2 Downloading Llama']); assert.equal(installs, 1);
    const n = got.length;
    assert.equal(await h.setup(() => {}, { install }), true);
    assert.equal(installs, 1); assert.ok(!got.slice(n).some(([u]) => u === '/api/pull'));
    assert.equal((await h.status()).model, 'llama3.2:3b');
  });
  await t.test('stopping is not an error', async () => {
    up = false;
    const p = h.setup(() => {}, { install: (_, signal) => new Promise((_ok, no) => { signal.addEventListener('abort', () => no(signal.reason)); setTimeout(h.stop, 20); }) });
    assert.equal(await p, false);
  });
  srv.close(); srv.closeAllConnections();
});
