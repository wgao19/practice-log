import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';
import { createApp } from '../server/app.js';
import { listBooks } from '../server/books.js';
import { openPostgres } from '../server/db.js';
import { prepareDatabase } from '../server/deploy.js';
import { MIGRATIONS, migrate } from '../server/migrations.js';
import { SAMPLE_LOGIN } from '../server/sample-data.js';
import { listSessions } from '../server/sessions.js';
import { localSite } from '../server/site.js';
import { resetTestDatabase } from '../server/test-database.js';
import { client, database, listen, serve } from './helpers.js';

const handles = async (db) => (await db.query('SELECT handle FROM users ORDER BY id')).map((u) => u.handle);
const addUser = (db, handle) => db.query('INSERT INTO users (handle, created_at) VALUES ($1, 0)', [handle]);

test('migrations run once, and a broken one changes nothing', async () => {
  const db = await database({ migrated: false });
  const first = ['CREATE TABLE a (x INT); INSERT INTO a VALUES (1);'];
  assert.equal(await migrate(db, first), 1);
  assert.equal(await migrate(db, first), 0);
  await assert.rejects(migrate(db, [...first, 'CREATE TABLE b (x INT)', 'NOT SQL']));
  assert.deepEqual(await db.query("SELECT to_regclass('b') AS b"), [{ b: null }]);
  assert.equal(await migrate(db, [...first, 'CREATE TABLE b (x INT)']), 1);
  assert.deepEqual(await db.query('SELECT x FROM a'), [{ x: 1 }]);
});

test('sessions from before types become practice, and lose nothing', async () => {
  const db = await database({ migrated: false });
  await migrate(db, MIGRATIONS.slice(0, 1));
  await addUser(db, 'clara');
  // How the version before types starts a session. It is still live during the deploy.
  const insert = (at) => db.query("INSERT INTO sessions (user_id, day, started_at, ended_at, notes) VALUES (1, '2026-12-01', $1, $1, 'x')", [at]);
  await insert(1);
  const before = await db.query('SELECT * FROM sessions');
  assert.equal(await migrate(db, MIGRATIONS.slice(0, 2)), 1);
  assert.deepEqual(await db.query('SELECT * FROM sessions'), before.map((s) => ({ ...s, type: 'practice' })));
  await insert(2);
  assert.deepEqual(await db.query('SELECT type FROM sessions'), [{ type: 'practice' }, { type: 'practice' }]);
});

test('sessions from before books are in their person’s first one, unchanged', async () => {
  const db = await database({ migrated: false });
  await migrate(db, MIGRATIONS.slice(0, 2));
  await addUser(db, 'clara');
  await addUser(db, 'robert');
  // How the version before books adds a session. It is still live during the deploy.
  const insert = (user, at) => db.query(`
    INSERT INTO sessions (user_id, day, started_at, ended_at, notes, type)
    VALUES ($1, '2026-12-01', $2, $3, 'x', 'lesson')`, [user, at, at + 1]);
  await insert(1, 1);
  await insert(2, 1);
  const before = await db.query('SELECT * FROM sessions ORDER BY id');
  assert.equal(await migrate(db, MIGRATIONS.slice(0, 3)), 1);
  assert.deepEqual(await db.query('SELECT * FROM sessions ORDER BY id'),
    before.map((s) => ({ ...s, book_id: null, instrument: null })));

  await addUser(db, 'joined_during_deploy');
  await insert(1, 5);
  await insert(3, 1);
  const books = await db.query('SELECT user_id, name, instruments FROM books ORDER BY user_id');
  assert.deepEqual(books, [1, 2, 3].map((user_id) => ({ user_id, name: 'My journal', instruments: [] })));
  for (const [user, count] of [[1, 2], [2, 1], [3, 1]]) {
    const [book] = await listBooks(db, user);
    const sessions = await listSessions(db, user);
    assert.deepEqual(sessions.map((s) => [s.bookId, s.instrument]), Array(count).fill([book.id, null]));
  }

  // The database itself keeps sessions in their own person's books, and books that have sessions.
  const [{ id: roberts }] = await listBooks(db, 2);
  await assert.rejects(db.query('UPDATE sessions SET book_id = $1 WHERE user_id = 1', [roberts]), /foreign key/);
  await db.query('UPDATE sessions SET book_id = $1 WHERE user_id = 2', [roberts]);
  await assert.rejects(db.query('DELETE FROM books WHERE id = $1', [roberts]), /foreign key/);
  // Removing a person still removes everything of theirs.
  await db.query('DELETE FROM users WHERE id = 2');
  assert.deepEqual([await listBooks(db, 2), await listSessions(db, 2)], [[], []]);
});

test('a production deploy keeps the data and adds none', async () => {
  const db = await database({ migrated: false });
  await prepareDatabase('production', db);
  await addUser(db, 'clara');
  await prepareDatabase('production', db);
  assert.deepEqual(await handles(db), ['clara']);
  await assert.rejects(prepareDatabase('production', null), /DATABASE_URL/);
});

test('a preview deploy resets the test database', async () => {
  const db = await database({ migrated: false });
  await prepareDatabase('preview', db);
  await addUser(db, 'visitor');
  await prepareDatabase('preview', db);
  assert.deepEqual(await handles(db), [SAMPLE_LOGIN.handle]);
  assert.match(await prepareDatabase('preview', null), /can’t log anyone in/);
});

test('a preview deploy never touches the live database', async () => {
  const db = await database();
  await assert.rejects(resetTestDatabase(db), /Refusing/); // no accounts yet
  await addUser(db, 'clara');
  await assert.rejects(prepareDatabase('preview', db), /Refusing/);
  assert.deepEqual(await handles(db), ['clara']);
});

test('a production deploy refuses a test database', async () => {
  const db = await database({ migrated: false });
  await prepareDatabase('preview', db);
  await assert.rejects(prepareDatabase('production', db), /test database/);
});

test('nothing happens outside Vercel', async () => {
  const db = await database({ migrated: false });
  await prepareDatabase(undefined, db);
  assert.deepEqual(await db.query("SELECT 1 FROM pg_tables WHERE schemaname = 'public'"), []);
});

test('the sample account has finished sessions, notes, breaks and pauses', async () => {
  const db = await database({ migrated: false });
  await resetTestDatabase(db);
  const call = client(await serve(db));
  assert.equal((await call('POST', '/login', SAMPLE_LOGIN)).status, 200);
  const { sessions, books } = await call('GET', '/sessions');
  assert.deepEqual(books.map((b) => b.name), ['My journal', 'Orchestra']);
  for (const book of books) assert.ok(sessions.some((s) => s.bookId === book.id), book.name);
  assert.deepEqual([...new Set(sessions.map((s) => s.instrument))].sort(), ['Viola', 'Violin', null]);
  assert.ok(sessions.length > 80);
  assert.ok(sessions.some((s) => s.notes) && sessions.some((s) => s.breakMs));
  assert.deepEqual([...new Set(sessions.map((s) => s.type))].sort(), ['lesson', 'performance', 'practice', 'rehearsal']);
  assert.ok(sessions.some((s) => s.pauses.length));
  for (const s of sessions) {
    assert.ok(s.endedAt > s.startedAt && s.endedAt < Date.now());
    for (const p of s.pauses) assert.ok(p.startedAt > s.startedAt && p.endedAt < s.endedAt);
  }
});

test('connecting is retried while the database wakes, but a query never is', async () => {
  let connects = 0;
  let queries = 0;
  class Pool extends pg.Pool {
    async connect() {
      if (++connects < 3) throw new Error('waking up');
      return { release() {}, async query() { queries++; throw new Error('cut off'); } };
    }
  }
  const db = openPostgres('postgres://test', { Pool, retryMs: 1 });
  await assert.rejects(db.query('SELECT 1'), /cut off/);
  assert.deepEqual([connects, queries], [3, 1]);
});

test('the local site sends the live site’s security headers', async () => {
  const url = await listen(localSite(createApp(null)));
  const { headers: [{ source, headers }] } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  assert.equal(source, '/(.*)');
  for (const path of ['/', '/js/app.js', '/api/me']) {
    const res = await fetch(url + path);
    for (const { key, value } of headers) assert.equal(res.headers.get(key), value, `${path} ${key}`);
  }
  assert.ok(headers.some((h) => h.key === 'Content-Security-Policy' && h.value.includes("frame-ancestors 'none'")));
});

// Vercel sends / to the app, not to public/index.html.
test('the app Vercel runs answers with the home page', async () => {
  const { default: app } = await import('../app.js');
  const res = await fetch(await listen(app));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html/);
  assert.equal(await res.text(), readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'));
});

test('the home screen icons exist and are the size they claim', async () => {
  const url = await listen(localSite(createApp(null)));
  const html = await (await fetch(url)).text();
  const manifest = await (await fetch(url + html.match(/rel="manifest" href="([^"]+)"/)[1])).json();
  const icons = [...manifest.icons, { src: html.match(/rel="apple-touch-icon" href="([^"]+)"/)[1], sizes: '180x180' }];
  for (const { src, sizes } of icons) {
    const res = await fetch(url + src);
    assert.equal(res.headers.get('content-type'), 'image/png', src);
    const png = Buffer.from(await res.arrayBuffer());
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});
