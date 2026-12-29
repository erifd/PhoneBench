'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('local API: needs the token, refuses browsers, reports errors', async () => {
  const dir = process.env.PHONEBENCH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'pbs-'));
  const { serve } = require('../lib/studio');
  const did = [];
  const srv = await serve(['x'], {
    seen: () => did.push('seen'), status: async () => ({ phones: [] }), screen: async () => Buffer.from('png'),
    start: (id) => did.push(`start ${id}`), stop: async () => { throw new Error('Nope'); }, select: () => {}, show: () => {},
    run: async (job, say) => { say('one'); if (job.module === 'bad') throw new Error('broke'); return 'two'; },
  });
  const s = JSON.parse(fs.readFileSync(path.join(dir, 'session.json')));
  const call = (route, o = {}) => fetch(`http://127.0.0.1:${s.port}${route}`, { ...o, headers: { 'x-phonebench-token': s.token, ...o.headers } });
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/status`)).status, 403);
  assert.equal((await call('/status', { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.deepEqual(await (await call('/status', { headers: { 'x-phonebench-client': 'studio' } })).json(), { phones: [] });
  assert.equal(await (await call('/screen?id=a')).text(), 'png');
  assert.equal((await call('/start', { method: 'POST', body: '{"id":"a"}' })).status, 200);
  const bad = await call('/stop', { method: 'POST', body: '{"id":"a"}' });
  assert.equal(bad.status, 500); assert.equal(await bad.text(), 'Nope');
  assert.equal((await call('/toString', { method: 'POST', body: '{}' })).status, 404);
  assert.deepEqual(did, ['seen', 'start a']);
  assert.deepEqual((await (await call('/run', { method: 'POST', body: '{"module":"bad"}' })).text()).trim().split('\n').map(JSON.parse), [{ text: 'one' }, { done: false, text: 'broke' }]);
  srv.close(); srv.closeAllConnections();
});
