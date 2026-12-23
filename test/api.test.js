import assert from 'node:assert/strict';
import { before, beforeEach, mock, test } from 'node:test';
import { TYPES } from '../server/sessions.js';
import { TYPES as NAMES } from '../public/js/types.js';
import { client as connect, database, serve } from './helpers.js';

const MIN = 60_000;
let db;
let base;

before(async () => { db = await database(); base = await serve(db); });
beforeEach(async () => {
  mock.timers.reset();
  await db.exec('TRUNCATE users, attempts CASCADE');
});

const client = (url = base) => connect(url);

async function member(handle) {
  const call = client();
  assert.equal((await call('POST', '/register', { handle, password: 'long enough' })).status, 201);
  return call;
}

const today = () => new Date().toISOString().slice(0, 10);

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

test('a burst of guesses at once gets no more tries than the limit', async () => {
  await member('clara');
  const results = await Promise.all(Array.from({ length: 15 }, () =>
    client()('POST', '/login', { handle: 'clara', password: 'wrong one' })));
  assert.equal(results.filter((r) => r.status === 401).length, 10);
});

test('the lockout ends, holds across servers, and is per address', async () => {
  const url = await serve(db, { trustProxy: true });
  const other = await serve(db, { trustProxy: true });
  const from = (address, server = url) => connect(server, { 'x-forwarded-for': address });
  const good = { handle: 'clara', password: 'long enough' };
  await from('192.0.2.1')('POST', '/register', good);
  for (let i = 0; i < 10; i++) await from('192.0.2.1')('POST', '/login', { ...good, password: 'wrong one' });
  assert.equal((await from('192.0.2.1', other)('POST', '/login', good)).status, 429);
  assert.equal((await from('192.0.2.2')('POST', '/login', good)).status, 200);
  mock.timers.enable({ apis: ['Date'], now: Date.now() + 16 * MIN });
  assert.equal((await from('192.0.2.1')('POST', '/login', good)).status, 200);
});

test('an invite code is required when one is set', async () => {
  const url = await serve(db, { inviteCode: 'fugue' });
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
  assert.equal((await robert('PATCH', `/sessions/${id}`, { type: 'lesson' })).status, 404);
  assert.equal((await clara('GET', '/sessions')).sessions[0].type, 'practice');
  assert.equal((await robert('POST', `/sessions/${id}/finish`)).status, 404);
  assert.equal((await robert('DELETE', `/sessions/${id}`)).status, 404);
});

test('a session has a type, practice unless told otherwise', async () => {
  const call = await member('clara');
  for (const type of ['gig', '', null, ['lesson'], 'toString']) {
    assert.equal((await call('POST', '/sessions', { day: today(), type })).status, 400, String(type));
  }
  for (const type of [undefined, ...TYPES]) {
    const { status, session } = await call('POST', '/sessions', { day: today(), type });
    assert.equal(status, 201);
    assert.equal(session.type, type ?? 'practice');
    assert.equal((await call('POST', `/sessions/${session.id}/finish`)).session.type, session.type);
  }
  assert.deepEqual((await call('GET', '/sessions')).sessions.map((s) => s.type).sort(), ['practice', ...TYPES].sort());
});

test('changing the type keeps notes and break time, and the other way round', async () => {
  const call = await member('clara');
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { session: { id } } = await call('POST', '/sessions', { day: today() });
  mock.timers.tick(30 * MIN);
  await call('POST', `/sessions/${id}/finish`);
  await call('PATCH', `/sessions/${id}`, { notes: 'Dvořák', breakMs: 5 * MIN });
  const pick = ({ type, notes, breakMs }) => ({ type, notes, breakMs });
  const lesson = { type: 'lesson', notes: 'Dvořák', breakMs: 5 * MIN };
  assert.deepEqual(pick((await call('PATCH', `/sessions/${id}`, { type: 'lesson' })).session), lesson);
  assert.equal((await call('PATCH', `/sessions/${id}`, { type: 'gig' })).status, 400);
  // What a tab opened before types existed sends.
  const saved = await call('PATCH', `/sessions/${id}`, { notes: 'Brahms', breakMs: 0 });
  assert.deepEqual(pick(saved.session), { type: 'lesson', notes: 'Brahms', breakMs: 0 });
});

test('the page and the server know the same types', () => {
  assert.deepEqual(Object.keys(NAMES), TYPES);
});

test('a start date far from today is refused', async () => {
  const call = await member('clara');
  for (const day of ['2020-01-01', 'today', undefined]) {
    assert.equal((await call('POST', '/sessions', { day })).status, 400);
  }
});

test('odd ids, handles and notes are handled, not server errors', async () => {
  const call = await member('clara');
  for (const id of ['1abc', '-1', '99999999999999999999', '%00', '0']) {
    assert.equal((await call('DELETE', `/sessions/${id}`)).status, 404, id);
  }
  assert.equal((await client()('POST', '/login', { handle: 'cl\0ara', password: 'long enough' })).status, 401);
  const { session: { id } } = await call('POST', '/sessions', { day: today() });
  assert.equal((await call('PATCH', `/sessions/${id}`, { notes: 'a\0b' })).session.notes, 'ab');
});

test('only one session can start, however many taps', async () => {
  const call = await member('clara');
  const results = await Promise.all(Array.from({ length: 5 }, () => call('POST', '/sessions', { day: today() })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
});

test('without a database the API says so', async () => {
  const res = await client(await serve(null))('GET', '/me');
  assert.equal(res.status, 503);
  assert.match(res.error, /database/);
});
