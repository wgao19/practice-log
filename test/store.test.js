import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadSessions, pause, remove, running, store } from '../public/js/store.js';

const session = { id: 7, startedAt: 1, endedAt: null, notes: '', pauses: [] };
const reply = (status, data) => ({ status, ok: status < 400, json: async () => data });

test('a reply already on its way doesn’t bring back a deleted session', async (t) => {
  const waiting = [];
  t.mock.method(globalThis, 'fetch', (url, { method }) => (method === 'DELETE'
    ? Promise.resolve(reply(204))
    : new Promise((resolve) => { waiting.push(resolve); })));
  store.sessions = [session];

  const paused = pause(7);
  const listed = loadSessions();
  await remove(7);
  waiting[0](reply(200, { session }));
  waiting[1](reply(200, { sessions: [session, { ...session, id: 6, endedAt: 2 }] }));
  await Promise.all([paused, listed]);

  assert.equal(running(), undefined);
  assert.deepEqual(store.sessions.map((s) => s.id), [6]);
});

test('a session stays when deleting it fails', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  store.sessions = [{ ...session, id: 8 }];
  await assert.rejects(remove(8), { status: 0 });
  assert.equal(running().id, 8);
});
