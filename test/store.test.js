import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addBook, current, importPast, loadSessions, moveTo, parts, pause, pick, readBook, readingBook, record, remove, removeBook, running, store, takeStart, updateBook } from '../public/js/store.js';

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

test('a large import goes in parts the server takes', () => {
  const sizes = (list) => parts(list).map((part) => part.length);
  assert.deepEqual(sizes(Array(1001).fill({ notes: '' })), [500, 500, 1]);
  assert.deepEqual(sizes([]), []);
  const long = Array(100).fill({ notes: '音'.repeat(20_000) }); // 60 kB each
  assert.equal(sizes(long).reduce((a, b) => a + b), 100);
  for (const part of parts(long)) assert.ok(Buffer.byteLength(JSON.stringify({ sessions: part })) < 2 * 1024 * 1024);
});

test('an import that fails partway says how much went in, and keeps it', async (t) => {
  const list = Array.from({ length: 700 }, (_, i) => ({ startedAt: i, endedAt: i + 1 }));
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    if (++calls === 2) throw new TypeError('offline');
    return reply(201, { sessions: JSON.parse(body).sessions.map((s) => ({ ...s, id: 1000 + s.startedAt })) });
  });
  store.sessions = [];
  await assert.rejects(importPast(list), { status: 0, added: 500, message: /^Added 500 of 700 sessions\. Can’t reach/ });
  assert.equal(store.sessions.length, 500);
});

test('every part of an import goes to the journal and instrument chosen', async (t) => {
  const list = Array.from({ length: 700 }, (_, i) => ({ startedAt: i, endedAt: i + 1 }));
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    sent.push(JSON.parse(body));
    return reply(201, { sessions: sent.at(-1).sessions.map((s) => ({ ...s, id: 2000 + s.startedAt })) });
  });
  store.sessions = [];
  assert.equal(await importPast(list, { bookId: 2, instrument: null }), 700);
  assert.deepEqual(sent.map(({ bookId, instrument, sessions }) => [bookId, instrument, sessions.length]), [[2, null, 500], [2, null, 200]]);
});

test('journals change here only once the server has changed them', async (t) => {
  const first = { id: 1, name: 'My journal', instruments: [] };
  const added = { id: 2, name: 'Early music', instruments: ['Harpsichord'] };
  let answer = reply(200, { sessions: [], books: [first] });
  t.mock.method(globalThis, 'fetch', async () => answer);
  await loadSessions();
  answer = reply(201, { book: added });
  await addBook(added);
  assert.deepEqual(store.books, [first, added]);
  answer = reply(200, { book: { ...first, name: 'Viola' } });
  await updateBook(1, { name: 'Viola' });
  assert.deepEqual(store.books.map((b) => b.name), ['Viola', 'Early music']);
  answer = reply(409, { error: 'No.' });
  for (const failing of [addBook(added), updateBook(2, { name: 'x' }), removeBook(2)]) await assert.rejects(failing, { status: 409 });
  assert.deepEqual(store.books.map((b) => b.name), ['Viola', 'Early music']);
  answer = reply(204);
  await removeBook(1);
  assert.deepEqual(store.books, [added]);
});

test('reading one journal goes back to all when it’s gone, or the only one', () => {
  const [first, second] = [{ id: 1 }, { id: 2 }];
  Object.assign(store, { books: [first, second], reading: 2 });
  assert.equal(readingBook(), second);
  store.books = [first, { id: 3 }];
  assert.equal(readingBook(), undefined);
  Object.assign(store, { books: [second], reading: 2 });
  assert.equal(readingBook(), undefined);
});

test('choosing a journal to read chooses it for recording, and the other way round', () => {
  const [viola, early] = [{ id: 1, name: 'Viola', instruments: ['Viola'] }, { id: 2, name: 'Early', instruments: ['Violin', 'Harpsichord'] }];
  Object.assign(store, { books: [viola, early], sessions: [], reading: null, picked: null });
  pick({ bookId: 2, instrument: 'Harpsichord' });
  assert.equal(readingBook(), undefined); // all stay on show
  readBook(2);
  assert.deepEqual(current(), { bookId: 2, instrument: 'Harpsichord' });
  readBook(1);
  assert.deepEqual(current(), { bookId: 1, instrument: 'Viola' });
  pick({ bookId: 2, instrument: 'Violin' });
  assert.equal(readingBook(), early);
  readBook(null);
  assert.deepEqual(current(), { bookId: 2, instrument: 'Violin' });
  Object.assign(store, { books: [], reading: null, picked: null });
});

test('the journal an empty one’s link asked for is used once', () => {
  store.startOn = { bookId: 2, instrument: null };
  assert.deepEqual(takeStart(), { bookId: 2, instrument: null });
  assert.equal(takeStart(), undefined);
});

test('moved and marked sessions change here only once the server has changed them', async (t) => {
  const at = (id, bookId, instrument) => ({ id, bookId, instrument, startedAt: -id, endedAt: 1 });
  let answer = reply(404, { error: 'No.' });
  t.mock.method(globalThis, 'fetch', async () => answer);
  store.books = [{ id: 1, instruments: [] }, { id: 2, instruments: ['Piano'] }];
  store.sessions = [at(101, 1, null), at(102, 1, 'Viola'), at(103, 1, null)];
  const before = store.sessions;
  await assert.rejects(moveTo(2, [101, 102]), { status: 404 });
  await assert.rejects(updateBook(1, { instruments: ['Viola'], markOlder: true }), { status: 404 });
  assert.equal(store.sessions, before);

  answer = reply(204);
  await moveTo(2, [101, 102], null);
  assert.deepEqual(store.sessions, [at(101, 2, null), at(102, 2, 'Viola'), at(103, 1, null)]);
  await moveTo(2, [102], 'Piano');
  assert.equal(store.sessions[1].instrument, 'Piano');
  answer = reply(200, { book: { id: 1, instruments: ['Viola'] } });
  await updateBook(1, { instruments: ['Viola'], markOlder: true });
  assert.deepEqual(store.sessions.map((s) => s.instrument), [null, 'Piano', 'Viola']);
});

test('changing the journal of the running session leaves its pauses and notes alone, whichever reply comes first', async (t) => {
  const waiting = [];
  t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => { waiting.push(resolve); }));
  const running = { ...session, id: 40, bookId: 1, instrument: null };
  const pauses = [{ startedAt: 2, endedAt: null }];
  const moved = { bookId: 2, instrument: 'Viola' };
  store.books = [{ id: 1, name: 'A', instruments: [] }, { id: 2, name: 'B', instruments: ['Viola'] }];

  for (const order of [[0, 1], [1, 0]]) {
    store.sessions = [running];
    waiting.length = 0;
    // The server saw each without the other.
    const replies = [{ ...running, ...moved }, { ...running, pauses, notes: 'Scales' }];
    const sent = [record(40, moved), pause(40)];
    for (const i of order) {
      waiting[i](reply(200, { session: replies[i] }));
      await sent[i];
    }
    assert.deepEqual(store.sessions, [{ ...running, ...moved, pauses, notes: 'Scales' }]);
  }
});
