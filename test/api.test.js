import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

const MIN = 60_000;
const servers = [];
let base;

async function serve(options) {
  const server = createApp(openDatabase(':memory:'), options).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  servers.push(server);
  return `http://localhost:${server.address().port}/api`;
}

function client(url = base) {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(url + path, {
      method,
      headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, ...(res.status === 204 ? {} : await res.json()) };
  };
}

async function member(handle) {
  const call = client();
  assert.equal((await call('POST', '/register', { handle, password: 'long enough' })).status, 201);
  return call;
}

const today = () => new Date().toISOString().slice(0, 10);

beforeEach(async () => { mock.timers.reset(); base = await serve(); });
after(() => servers.forEach((s) => { s.closeAllConnections(); s.close(); }));

test('handles are unique whatever their case', async () => {
  await member('Clara');
  const res = await client()('POST', '/register', { handle: 'clara', password: 'long enough' });
  assert.equal(res.status, 409);
});

test('bad handles and short passwords are refused', async () => {
  for (const handle of ['ab', 'has space', 'x'.repeat(21), 'é_é_é', null]) {
    assert.equal((await client()('POST', '/register', { handle, password: 'long enough' })).status, 400);
  }
  assert.equal((await client()('POST', '/register', { handle: 'clara', password: 'short' })).status, 400);
});

test('logging in and out', async () => {
  await member('clara');
  const call = client();
  assert.equal((await call('POST', '/login', { handle: 'clara', password: 'wrong one' })).status, 401);
  assert.equal((await call('GET', '/sessions')).status, 401);
  assert.equal((await call('POST', '/login', { handle: 'CLARA', password: 'long enough' })).handle, 'clara');
  assert.equal((await call('GET', '/me')).handle, 'clara');
  await call('POST', '/logout');
  assert.equal((await call('GET', '/me')).handle, null);
});

test('repeated wrong passwords are locked out', async () => {
  await member('clara');
  const call = client();
  for (let i = 0; i < 10; i++) await call('POST', '/login', { handle: 'clara', password: 'wrong one' });
  assert.equal((await call('POST', '/login', { handle: 'clara', password: 'long enough' })).status, 429);
});

test('an invite code is required when one is set', async () => {
  const url = await serve({ inviteCode: 'fugue' });
  const fields = { handle: 'clara', password: 'long enough' };
  assert.equal((await client(url)('POST', '/register', fields)).status, 403);
  assert.equal((await client(url)('POST', '/register', { ...fields, invite: 'fugue' })).status, 201);
});

test('a session with a pause, a break and notes', async () => {
  const call = await member('clara');
  mock.timers.enable({ apis: ['Date'], now: Date.now() });

  const { session: { id } } = await call('POST', '/sessions', { day: today() });
  assert.equal((await call('POST', '/sessions', { day: today() })).status, 409);
  mock.timers.tick(20 * MIN);
  await call('POST', `/sessions/${id}/pause`);
  await call('POST', `/sessions/${id}/pause`); // a double tap
  mock.timers.tick(5 * MIN);
  await call('POST', `/sessions/${id}/resume`);
  mock.timers.tick(10 * MIN);
  await call('POST', `/sessions/${id}/pause`);
  mock.timers.tick(MIN);
  const { session } = await call('POST', `/sessions/${id}/finish`); // finishing closes the pause

  assert.equal(session.endedAt - session.startedAt, 36 * MIN);
  assert.deepEqual(session.pauses.map((p) => (p.endedAt - p.startedAt) / MIN), [5, 1]);
  assert.equal((await call('POST', `/sessions/${id}/pause`)).status, 409);

  assert.equal((await call('PATCH', `/sessions/${id}`, { breakMs: 31 * MIN })).status, 400);
  assert.equal((await call('PATCH', `/sessions/${id}`, { breakMs: -1 })).status, 400);
  const saved = await call('PATCH', `/sessions/${id}`, { breakMs: 30 * MIN, notes: 'Dvořák' });
  assert.equal(saved.session.breakMs, 30 * MIN);
  assert.equal((await call('GET', '/sessions')).sessions[0].notes, 'Dvořák');

  assert.equal((await call('DELETE', `/sessions/${id}`)).status, 204);
  assert.deepEqual((await call('GET', '/sessions')).sessions, []);
});

test('nobody can see or change someone else’s sessions', async () => {
  const clara = await member('clara');
  const robert = await member('robert');
  const { session: { id } } = await clara('POST', '/sessions', { day: today() });
  assert.deepEqual((await robert('GET', '/sessions')).sessions, []);
  assert.equal((await robert('PATCH', `/sessions/${id}`, { notes: 'x' })).status, 404);
  assert.equal((await robert('POST', `/sessions/${id}/finish`)).status, 404);
  assert.equal((await robert('DELETE', `/sessions/${id}`)).status, 404);
});

test('a start date far from today is refused', async () => {
  const call = await member('clara');
  for (const day of ['2020-01-01', 'today', undefined]) {
    assert.equal((await call('POST', '/sessions', { day })).status, 400);
  }
});
