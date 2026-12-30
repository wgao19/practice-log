import assert from 'node:assert/strict';
import { test } from 'node:test';
import { day, time } from '../public/js/format.js';
import { addDevice, listDevices, removeDevice, renameDevice, store } from '../public/js/store.js';
import { lastUsed } from '../public/js/views/devices.js';

test('a device says when it was last used', () => {
  const now = new Date(2026, 11, 28, 17, 4).getTime();
  const at = (...date) => lastUsed(new Date(...date).getTime(), now);
  assert.equal(lastUsed(null, now), 'Not used yet');
  assert.equal(at(2026, 11, 28, 0, 1), `Last used today at ${time(new Date(2026, 11, 28, 0, 1))}`);
  assert.equal(at(2026, 11, 27, 23, 59), `Last used ${day('2026-12-27', { day: 'numeric', month: 'long' })}`);
  const older = at(2025, 11, 28, 17, 4);
  assert.equal(older, `Last used ${day('2025-12-28', { day: 'numeric', month: 'long', year: 'numeric' })}`);
  assert.match(older, /2025/);
});

test('devices are managed through the server, and a key isn’t kept', async (t) => {
  const siri = { id: 3, name: 'Siri', kind: 'timer', createdAt: 1, lastUsedAt: null };
  const sent = [];
  const answers = [[200, { keys: [siri] }], [201, { key: siri, secret: 'pl_secret' }], [200, { key: { ...siri, name: 'Phone' } }], [204]];
  t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    sent.push([method, url, body && JSON.parse(body)]);
    const [status, data] = answers.shift();
    return { status, ok: true, json: async () => data };
  });
  assert.deepEqual(await listDevices(), [siri]);
  assert.deepEqual(await addDevice('Siri', 'timer'), { key: siri, secret: 'pl_secret' });
  assert.ok(!JSON.stringify(store).includes('pl_secret'));
  assert.equal((await renameDevice(3, 'Phone')).name, 'Phone');
  await removeDevice(3);
  assert.deepEqual(sent, [
    ['GET', '/api/keys', undefined], ['POST', '/api/keys', { name: 'Siri', kind: 'timer' }],
    ['PATCH', '/api/keys/3', { name: 'Phone' }], ['DELETE', '/api/keys/3', undefined],
  ]);
});
