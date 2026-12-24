import assert from 'node:assert/strict';
import { before, beforeEach, test } from 'node:test';
import { client as connect, database, serve } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
let db;
let base;

before(async () => { db = await database(); base = await serve(db); });
beforeEach(() => db.exec('TRUNCATE users, attempts CASCADE'));

async function member(handle = 'clara') {
  const call = connect(base);
  assert.equal((await call('POST', '/register', { handle, password: 'long enough' })).status, 201);
  return call;
}

const books = async (call) => (await call('GET', '/sessions')).books;
const addBook = async (call, name, instruments) => (await call('POST', '/books', { name, instruments })).book;
const today = () => new Date().toISOString().slice(0, 10);

// A half-hour session at the same time `ago` days before now.
function past(ago, fields) {
  const startedAt = Date.now() - ago * DAY;
  return { day: new Date(startedAt).toISOString().slice(0, 10), startedAt, endedAt: startedAt + 30 * MIN, type: 'practice', ...fields };
}
const place = ({ bookId, instrument }) => ({ bookId, instrument });

test('everyone starts with one book, and what doesn’t name a book goes there', async () => {
  const call = await member();
  const [first, ...others] = await books(call);
  assert.deepEqual(others, []);
  assert.deepEqual({ ...first, id: 0 }, { id: 0, name: 'My journal', instruments: [], createdAt: null });
  await addBook(call, 'Strings', ['Viola']);

  // What the version before books sends.
  const { session } = await call('POST', '/sessions', { day: today(), type: 'practice' });
  await call('POST', `/sessions/${session.id}/finish`);
  const saved = await call('PATCH', `/sessions/${session.id}`, { notes: 'x', breakMs: 0, type: 'lesson' });
  const added = await call('POST', '/sessions/past', past(1));
  const imported = await call('POST', '/sessions/import', { sessions: [past(2)] });
  for (const s of [session, saved.session, added.session, imported.sessions[0]]) {
    assert.deepEqual(place(s), { bookId: first.id, instrument: null });
  }
});

test('a book can be added, renamed and given instruments', async () => {
  const call = await member();
  const { status, book } = await call('POST', '/books', { name: '  Chamber \n music ', instruments: [' Viola', 'Viola  d’amore'] });
  assert.equal(status, 201);
  assert.deepEqual({ ...book, id: 0, createdAt: 0 }, { id: 0, name: 'Chamber music', instruments: ['Viola', 'Viola d’amore'], createdAt: 0 });
  assert.ok(Math.abs(book.createdAt - Date.now()) < 60_000);
  assert.equal((await books(call))[0].createdAt, null, 'the first one comes with the account');
  assert.deepEqual((await call('PATCH', `/books/${book.id}`, { name: 'Quartet' })).book, { ...book, name: 'Quartet' });
  assert.deepEqual((await call('PATCH', `/books/${book.id}`, { instruments: [] })).book, { ...book, name: 'Quartet', instruments: [] });
  assert.deepEqual((await addBook(call, 'Plain')).instruments, []);
  assert.deepEqual((await books(call)).map((b) => b.name), ['My journal', 'Quartet', 'Plain']);
});

test('a book that can’t be right is refused', async () => {
  const call = await member();
  const [first] = await books(call);
  const names = Array.from({ length: 51 }, (_, i) => `Drum ${i}`);
  for (const [why, fields] of Object.entries({
    'an empty name': { name: '' },
    'only spaces': { name: ' \0\n ' },
    'a name nobody can see': { name: '\u200b\u2060\u3164\u2800' },
    'a name that isn’t text': { name: 7 },
    'null': { name: null },
    'a long name': { name: 'x'.repeat(61) },
    'the same instrument twice': { instruments: ['Viola', ' vIOLA '] },
    'an instrument with no name': { instruments: [' '] },
    'an instrument nobody can see': { instruments: ['Viola', '\u200b'] },
    'an instrument that isn’t text': { instruments: [null] },
    'instruments that aren’t a list': { instruments: 'Viola' },
    'too many instruments': { instruments: names },
    'a long instrument': { instruments: ['x'.repeat(41)] },
  })) {
    for (const [method, path] of [['POST', '/books'], ['PATCH', `/books/${first.id}`]]) {
      const res = await call(method, path, { name: 'Fine', ...fields });
      assert.equal(res.status, 400, `${method}: ${why}`);
      assert.notEqual(res.error, 'Something went wrong. Try again.', why);
    }
  }
  assert.equal((await call('POST', '/books', {})).status, 400);
  assert.deepEqual(await books(call), [first]);
  const most = { name: 'x'.repeat(60), instruments: names.slice(1).map((n) => n.padEnd(40, 'x')) };
  assert.equal((await call('POST', '/books', most)).status, 201);
});

test('every way of adding a session takes a book and an instrument', async () => {
  const call = await member();
  const { id: bookId } = await addBook(call, 'Strings', ['Violin', 'Viola']);
  const sent = { bookId, instrument: 'viola' };
  const expected = { bookId, instrument: 'Viola' }; // as the book spells it
  const { session } = await call('POST', '/sessions', { day: today(), ...sent });
  const finished = await call('POST', `/sessions/${session.id}/finish`);
  const added = await call('POST', '/sessions/past', past(1, sent));
  const imported = await call('POST', '/sessions/import', { sessions: [past(2), past(3)], ...sent });
  assert.equal(imported.sessions.length, 2);
  for (const s of [session, finished.session, added.session, ...imported.sessions]) assert.deepEqual(place(s), expected);
  for (const s of (await call('GET', '/sessions')).sessions) assert.deepEqual(place(s), expected);

  assert.equal((await call('POST', '/sessions/past', past(4, { bookId }))).session.instrument, null);
  for (const instrument of ['Tuba', '', 7, ['Viola']]) {
    const wrong = { bookId, instrument };
    assert.equal((await call('POST', '/sessions', { day: today(), ...wrong })).status, 400);
    assert.equal((await call('POST', '/sessions/past', past(5, wrong))).status, 400);
    assert.equal((await call('POST', '/sessions/import', { sessions: [past(5)], ...wrong })).status, 400);
    assert.equal((await call('PATCH', `/sessions/${session.id}`, wrong)).status, 400);
  }
  assert.equal((await call('GET', '/sessions')).sessions.length, 5);
});

test('a session keeps an instrument that is taken out of its book, and can still be edited', async () => {
  const call = await member();
  const { id: bookId } = await addBook(call, 'Strings', ['Violin', 'Viola']);
  const { session: { id } } = await call('POST', '/sessions/past', past(1, { bookId, instrument: 'Viola' }));
  await call('PATCH', `/books/${bookId}`, { instruments: ['Violin'] });
  const edit = async (fields) => (await call('PATCH', `/sessions/${id}`, fields)).session;
  assert.equal((await edit({ notes: 'x' })).instrument, 'Viola');
  const whole = await edit({ notes: 'y', type: 'lesson', breakMs: MIN, bookId, instrument: 'Viola' });
  assert.deepEqual([whole.instrument, whole.notes, whole.type, whole.breakMs], ['Viola', 'y', 'lesson', MIN]);
  assert.equal((await edit({ instrument: 'Violin' })).instrument, 'Violin');
  assert.equal((await call('PATCH', `/sessions/${id}`, { instrument: 'Viola' })).status, 400); // no longer its own
  assert.equal((await edit({ instrument: null })).instrument, null);
});

test('a session can be moved to another book', async () => {
  const call = await member();
  const [first] = await books(call);
  const strings = await addBook(call, 'Strings', ['Viola']);
  const mixed = await addBook(call, 'Mixed', ['Piano', 'Viola']);
  const { session: { id } } = await call('POST', '/sessions/past', past(1, { notes: 'x' }));
  const move = (fields) => call('PATCH', `/sessions/${id}`, fields);
  assert.deepEqual(place((await move({ bookId: strings.id, instrument: 'Viola' })).session), { bookId: strings.id, instrument: 'Viola' });
  assert.deepEqual(place((await move({ bookId: mixed.id })).session), { bookId: mixed.id, instrument: 'Viola' });
  // Its instrument isn't dropped without being asked.
  assert.equal((await move({ bookId: first.id })).status, 400);
  const { session } = await move({ bookId: first.id, instrument: null });
  assert.deepEqual([session.bookId, session.instrument, session.notes], [first.id, null, 'x']);
  // Nothing moves when the rest of the edit is refused.
  assert.equal((await move({ bookId: mixed.id, breakMs: DAY })).status, 400);
  assert.equal((await call('GET', '/sessions')).sessions[0].bookId, first.id);
});

test('only an empty book can be deleted, and never the last one', async () => {
  const call = await member();
  const [first] = await books(call);
  const only = await call('DELETE', `/books/${first.id}`);
  assert.equal(only.status, 409);
  assert.match(only.error, /only journal,/);

  const strings = await addBook(call, 'Strings', []);
  const { session } = await call('POST', '/sessions/past', past(1, { bookId: strings.id }));
  const full = await call('DELETE', `/books/${strings.id}`);
  assert.equal(full.status, 409);
  assert.match(full.error, /has sessions/);

  // A session from before books counts as in the first one.
  await db.query('UPDATE sessions SET book_id = NULL WHERE id = $1', [session.id]);
  assert.equal((await call('DELETE', `/books/${first.id}`)).status, 409);
  assert.equal((await call('DELETE', `/books/${strings.id}`)).status, 204);
  assert.equal((await call('DELETE', `/books/${strings.id}`)).status, 404);
  assert.deepEqual(await books(call), [first]);
  assert.equal((await call('GET', '/sessions')).sessions.length, 1);

  const next = await addBook(call, 'Next', []);
  await call('PATCH', `/sessions/${session.id}`, { bookId: next.id });
  assert.equal((await call('DELETE', `/books/${first.id}`)).status, 204);
  assert.equal((await call('POST', '/sessions/past', past(2))).session.bookId, next.id); // now the first
});

test('books need a login, and someone else’s looks like it doesn’t exist', async () => {
  const clara = await member();
  const robert = await member('robert');
  const theirs = await addBook(robert, 'Lieder', ['Voice']);
  const { session } = await clara('POST', '/sessions/past', past(1));
  const [{ id: robertId }] = await db.query("SELECT id FROM users WHERE handle = 'robert'");

  const visitor = connect(base);
  assert.equal((await visitor('POST', '/books', { name: 'x' })).status, 401);
  assert.equal((await visitor('PATCH', `/books/${theirs.id}`, { name: 'x' })).status, 401);
  assert.equal((await visitor('DELETE', `/books/${theirs.id}`)).status, 401);

  for (const id of [theirs.id, 0, '1abc', '99999999999999999999']) {
    assert.equal((await clara('PATCH', `/books/${id}`, { name: 'Mine' })).status, 404);
    assert.equal((await clara('DELETE', `/books/${id}`)).status, 404);
  }
  for (const bookId of [theirs.id, 0, null, String(session.bookId)]) {
    assert.equal((await clara('POST', '/sessions', { day: today(), bookId })).status, 404);
    assert.equal((await clara('POST', '/sessions/past', past(2, { bookId }))).status, 404);
    assert.equal((await clara('POST', '/sessions/import', { sessions: [past(2)], bookId })).status, 404);
    assert.equal((await clara('PATCH', `/sessions/${session.id}`, { bookId })).status, 404);
  }
  assert.equal((await robert('PATCH', `/sessions/${session.id}`, { bookId: theirs.id })).status, 404);

  await clara('POST', '/books', { name: 'Mine', user_id: robertId, userId: robertId });
  assert.deepEqual((await books(robert)).map((b) => b.name), ['My journal', 'Lieder']);
  assert.deepEqual((await books(clara)).map((b) => b.name), ['My journal', 'Mine']);
  assert.deepEqual((await clara('GET', '/sessions')).sessions, [session]);
});

test('two past sessions can’t be at the same time, whichever books they’re in', async () => {
  const call = await member();
  const { id: bookId } = await addBook(call, 'Strings', []);
  const session = past(1);
  assert.equal((await call('POST', '/sessions/past', session)).status, 201);
  assert.equal((await call('POST', '/sessions/past', { ...session, bookId })).status, 409);
  assert.deepEqual((await call('POST', '/sessions/import', { sessions: [session], bookId })).sessions, []);
});
