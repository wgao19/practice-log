import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, beforeEach, mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { totalsByDay } from '../public/js/stats.js';
import { createApp } from '../server/app.js';
import { tokenHash } from '../server/auth.js';
import { openLocal } from '../server/local-db.js';
import { MIGRATIONS, migrate } from '../server/migrations.js';
import { spoken } from '../server/timer.js';
import { client as connect, database, serve } from './helpers.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
let db;
let base;

before(async () => { db = await database(); base = await serve(db); });
beforeEach(async () => {
  mock.timers.reset();
  await db.exec('TRUNCATE users, attempts CASCADE');
});

const today = () => new Date().toISOString().slice(0, 10);
const bearer = (secret, url = base, headers = {}) => connect(url, { authorization: `Bearer ${secret}`, ...headers });

async function member(handle = 'clara') {
  const call = connect(base);
  assert.equal((await call('POST', '/register', { handle, password: 'long enough' })).status, 201);
  return call;
}

/** Someone logged in, their key, and `say(action, fields)` → the sentence, checked to be a 200 in `state`. */
async function connected(handle, kind) {
  const call = await member(handle);
  const { key, secret } = await call('POST', '/keys', { name: 'Siri', kind });
  const timer = (action, fields) => bearer(secret)('POST', '/timer', { action, day: today(), ...fields });
  const says = async (action, state, say, fields) => {
    const { setCookie, now, session, ...answer } = await timer(action, fields);
    assert.deepEqual(answer, { status: 200, ok: true, state, say });
    return { now, session };
  };
  return { call, key, secret, timer, says };
}

const clock = () => {
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  return (minutes) => mock.timers.tick(minutes * MIN);
};
const sessionsOf = async (call) => (await call('GET', '/sessions')).sessions;

test('a whole practice by voice, saying everything twice', async () => {
  const wait = clock();
  const { call, says } = await connected();
  for (const action of ['hold', 'continue', 'finish', 'status']) await says(action, 'idle', 'Nothing is running.');
  assert.deepEqual(await sessionsOf(call), []);

  await says('start', 'running', 'Started.');
  await says('start', 'running', 'Already practicing, for less than a minute.');
  wait(20);
  await says('start', 'running', 'Already practicing, for 20 minutes.');
  await says('status', 'running', 'Practicing, for 20 minutes.');
  await says('continue', 'running', 'You’re not on hold. 20 minutes so far.');
  wait(22);
  await says('hold', 'held', 'On hold, after 42 minutes.');
  wait(5);
  await says('hold', 'held', 'Already on hold, after 42 minutes.');
  await says('status', 'held', 'On hold, after 42 minutes.');
  const [before] = await sessionsOf(call);
  await says('start', 'held', 'You’re on hold, after 42 minutes. To carry on, say back to practice.');
  assert.deepEqual(await sessionsOf(call), [before]);
  wait(3);
  await says('continue', 'running', 'Welcome back. That break was 8 minutes.');
  await says('continue', 'running', 'You’re not on hold. 42 minutes so far.');
  wait(33);
  await says('finish', 'idle', 'Saved. 1 hour 15 minutes.');
  await says('finish', 'idle', 'Nothing is running.');

  const [session, ...others] = await sessionsOf(call);
  assert.deepEqual(others, []);
  assert.equal(session.endedAt - session.startedAt, 83 * MIN);
  assert.deepEqual(session.pauses.map((p) => p.endedAt - p.startedAt), [8 * MIN]);
});

test('finishing on hold leaves the break out, and a second break is timed on its own', async () => {
  const wait = clock();
  const { call, says } = await connected();
  await says('start', 'running', 'Started.');
  wait(10);
  await says('hold', 'held', 'On hold, after 10 minutes.');
  wait(61);
  await says('continue', 'running', 'Welcome back. That break was 1 hour 1 minute.');
  wait(1);
  await says('hold', 'held', 'On hold, after 11 minutes.');
  await says('continue', 'running', 'Welcome back. That break was less than a minute.');
  await says('hold', 'held', 'On hold, after 11 minutes.');
  wait(30);
  await says('finish', 'idle', 'Saved. 11 minutes.');
  const [{ pauses }] = await sessionsOf(call);
  assert.ok(pauses.every((p) => p.endedAt));
});

test('every answer has the times of the session as it is after the action, and the server’s own', async () => {
  const wait = clock();
  const { call, says } = await connected();
  const [{ id: bookId }] = (await call('GET', '/sessions')).books;
  await call('PATCH', `/books/${bookId}`, { name: 'Lessons', instruments: ['Viola'] });
  const start = Date.now();
  const at = (minutes) => start + minutes * MIN;
  const expected = (minutes, played, pauses = [], endedAt = null) => ({
    now: at(minutes),
    session: {
      type: 'lesson', journal: 'Lessons', instrument: 'Viola', startedAt: start, endedAt,
      pauses: pauses.map(([from, to]) => ({ startedAt: at(from), endedAt: to === undefined ? null : at(to) })),
      practiceMs: played * MIN,
    },
  });
  const nothing = (minutes) => ({ now: at(minutes), session: null });

  for (const action of ['status', 'hold', 'continue', 'finish']) {
    assert.deepEqual(await says(action, 'idle', 'Nothing is running.'), nothing(0), action);
  }
  assert.deepEqual(await says('start', 'running', 'Lesson started. Viola.', { type: 'lesson' }), expected(0, 0));
  wait(10);
  assert.deepEqual(await says('status', 'running', 'Your lesson is running. 10 minutes so far.'), expected(10, 10));
  assert.deepEqual(await says('start', 'running', 'Your lesson is already running. 10 minutes so far.'), expected(10, 10));
  assert.deepEqual(await says('hold', 'held', 'On hold, after 10 minutes.'), expected(10, 10, [[10]]));
  wait(4);
  assert.deepEqual(await says('hold', 'held', 'Already on hold, after 10 minutes.'), expected(14, 10, [[10]]));
  assert.deepEqual(await says('status', 'held', 'On hold, after 10 minutes.'), expected(14, 10, [[10]]));
  assert.deepEqual(await says('start', 'held', 'You’re on hold, after 10 minutes. To carry on, say back to practice.'),
    expected(14, 10, [[10]]));
  assert.deepEqual(await says('continue', 'running', 'Welcome back. That break was 4 minutes.'), expected(14, 10, [[10, 14]]));
  wait(6);
  assert.deepEqual(await says('continue', 'running', 'You’re not on hold. 16 minutes so far.'), expected(20, 16, [[10, 14]]));
  await says('hold', 'held', 'On hold, after 16 minutes.');
  wait(5);
  // Finished during a break, which ends with it.
  assert.deepEqual(await says('finish', 'idle', 'Saved. 16 minutes.'), expected(25, 16, [[10, 14], [20, 25]], at(25)));
  assert.deepEqual(await says('finish', 'idle', 'Nothing is running.'), nothing(25));
  assert.deepEqual(await says('status', 'idle', 'Nothing is running.'), nothing(25));
});

test('a session started in the app is described too, but never its notes, or any other session', async () => {
  const { call, timer } = await connected();
  const startedAt = Date.now() - DAY;
  await call('POST', '/sessions/past', {
    day: new Date(startedAt).toISOString().slice(0, 10), startedAt, endedAt: startedAt + MIN, notes: 'private past', type: 'performance',
  });
  const { book } = await call('POST', '/books', { name: 'Quartet', instruments: ['Cello'] });
  await call('POST', '/books', { name: 'Secret choir', instruments: ['Tuba'] });
  const answers = [await timer('status')];
  const { session } = await call('POST', '/sessions', { day: today(), type: 'rehearsal', bookId: book.id, instrument: 'Cello' });
  await call('PATCH', `/sessions/${session.id}`, { notes: 'private now' });
  for (const action of ['status', 'start', 'hold', 'hold', 'continue', 'continue', 'finish', 'finish', 'status']) {
    answers.push(await timer(action));
  }

  assert.deepEqual(answers.map((a) => a.session?.startedAt ?? null),
    [null, ...Array(7).fill(session.startedAt), null, null]);
  for (const { status, session: described } of answers) {
    assert.equal(status, 200);
    if (!described) continue;
    const { type, journal, instrument } = described;
    assert.deepEqual([type, journal, instrument], ['rehearsal', 'Quartet', 'Cello']);
    assert.deepEqual(Object.keys(described).sort(),
      ['endedAt', 'instrument', 'journal', 'pauses', 'practiceMs', 'startedAt', 'type']);
  }
  assert.doesNotMatch(JSON.stringify(answers), /notes|private|Secret|Tuba|performance/);
});

test('times are said in whole hours and minutes', () => {
  const said = [[0, 'less than a minute'], [59_999, 'less than a minute'], [MIN, '1 minute'], [2 * MIN, '2 minutes'],
    [60 * MIN, '1 hour'], [61 * MIN, '1 hour 1 minute'], [75 * MIN, '1 hour 15 minutes'], [120 * MIN, '2 hours']];
  for (const [ms, words] of said) assert.equal(spoken(ms), words);
});

test('other types have their own words', async () => {
  const wait = clock();
  const { call, says, timer } = await connected();
  await says('start', 'running', 'Lesson started.', { type: ' Lesson ', instrument: '' });
  await says('status', 'running', 'Your lesson is running. Less than a minute so far.');
  wait(5);
  await says('start', 'running', 'Your lesson is already running. 5 minutes so far.');
  await says('hold', 'held', 'On hold, after 5 minutes.');
  await says('finish', 'idle', 'Saved. 5 minutes.');
  assert.equal((await sessionsOf(call))[0].type, 'lesson');
  await says('start', 'running', 'Rehearsal started.', { type: 'rehearsal' });
  await says('finish', 'idle', 'Saved. Less than a minute.');
  await says('start', 'running', 'Performance started.', { type: 'performance' });
  await says('finish', 'idle', 'Saved. Less than a minute.');
  await says('start', 'running', 'Started.', { type: '' });
  await says('finish', 'idle', 'Saved. Less than a minute.');
  const { status, say } = await timer('start', { type: 'gig' });
  assert.deepEqual([status, say], [400, 'Choose practice, lesson, rehearsal or performance.']);
});

test('without a named instrument it starts on what was used last', async () => {
  const { call, says } = await connected();
  const [first] = (await call('GET', '/sessions')).books;
  const startsOn = async (say, place, fields) => {
    await says('start', 'running', say, fields);
    const [{ id, bookId, instrument }] = await sessionsOf(call);
    assert.deepEqual({ bookId, instrument }, place);
    await call('DELETE', `/sessions/${id}`);
  };
  const past = (ago, fields) => {
    const startedAt = Date.now() - ago * DAY;
    return call('POST', '/sessions/past',
      { day: new Date(startedAt).toISOString().slice(0, 10), startedAt, endedAt: startedAt + MIN, ...fields });
  };

  await call('PATCH', `/books/${first.id}`, { instruments: ['Violin', 'Viola'] });
  await startsOn('Started. Violin.', { bookId: first.id, instrument: 'Violin' });
  await past(3, { bookId: first.id, instrument: 'Viola' });
  await startsOn('Started. Viola.', { bookId: first.id, instrument: 'Viola' });

  // A journal that was just made is what someone means to use next.
  const { book: quartet } = await call('POST', '/books', { name: 'Quartet', instruments: ['Viola', 'Cello'] });
  const { book: choir } = await call('POST', '/books', { name: 'Choir' });
  await startsOn('Started. Choir.', { bookId: choir.id, instrument: null });
  await db.query('UPDATE books SET created_at = 1');
  await startsOn('Started. Viola.', { bookId: first.id, instrument: 'Viola' });

  // Named, in any capitals: the journal used last, or the only one that has it.
  await startsOn('Started. Violin.', { bookId: first.id, instrument: 'Violin' }, { instrument: ' vIOLIN ' });
  await startsOn('Started. Cello.', { bookId: quartet.id, instrument: 'Cello' }, { instrument: 'cello' });
  await startsOn('Started. Viola.', { bookId: first.id, instrument: 'Viola' }, { instrument: 'viola' });

  // In several journals, and not the one used last: where it was played last, or else the oldest.
  await past(1, { bookId: choir.id, instrument: null });
  await startsOn('Started. Viola.', { bookId: first.id, instrument: 'Viola' }, { instrument: 'viola' });
  await past(2, { bookId: quartet.id, instrument: 'Viola' });
  await startsOn('Started. Viola.', { bookId: quartet.id, instrument: 'Viola' }, { instrument: 'viola' });
  await call('PATCH', `/books/${first.id}`, { instruments: ['Oboe'] });
  await call('PATCH', `/books/${quartet.id}`, { instruments: ['Oboe'] });
  await startsOn('Started. Oboe.', { bookId: first.id, instrument: 'Oboe' }, { instrument: 'oboe' });
});

test('what can’t be done is said, and nothing starts', async () => {
  const { call, secret, timer } = await connected();
  const date = 'Your device’s date looks wrong. Check it and try again.';
  const what = 'The timer can’t do that. It can start, hold, continue, finish, move the last pause or resume earlier, or say its status.';
  for (const [action, fields, say] of [
    ['start', { instrument: 'Oboe' }, 'I can’t find Oboe in your journals.'],
    ['start', { instrument: 'x'.repeat(41) }, 'I can’t find that instrument in your journals.'],
    ['start', { instrument: '\u200b' }, 'I can’t find that instrument in your journals.'],
    ['start', { instrument: ['Viola'] }, 'The type and the instrument must be words.'],
    ['start', { day: undefined }, date],
    ['start', { day: '2020-01-01' }, date],
    ['delete', {}, what], ['constructor', {}, what], [undefined, {}, what], [['start'], {}, what],
  ]) {
    assert.deepEqual(await timer(action, fields), { status: 400, setCookie: null, ok: false, say });
  }
  const raw = (method, path, body) => fetch(`${base}/timer${path}`, {
    method, body, headers: { authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
  });
  for (const [method, path, body, status] of [
    ['POST', '', '{', 400], ['POST', '', '[]', 400], ['POST', '', undefined, 400],
    ['POST', '', JSON.stringify({ action: 'x'.repeat(20_000) }), 413],
    ['GET', '', undefined, 404], ['POST', '/sessions', '{}', 404], ['DELETE', '/1', undefined, 404],
  ]) {
    const res = await raw(method, path, body);
    const { ok, say } = await res.json();
    assert.deepEqual([res.status, ok, typeof say], [status, false, 'string'], `${method} ${path} ${body?.slice(0, 9)}`);
  }
  assert.deepEqual(await sessionsOf(call), []);
});

test('without a database, or when it fails, there is still a sentence', async (t) => {
  const none = await bearer('x', await serve(null))('POST', '/timer', { action: 'status' });
  assert.deepEqual(none, { status: 503, setCookie: null, ok: false, say: 'The database isn’t set up here yet.' });
  const logged = t.mock.method(console, 'error', () => {});
  const secret = `pl_${'a'.repeat(43)}`;
  const broken = await serve({ query: async () => { throw new Error('cut off'); } });
  const answer = await bearer(secret, broken)('POST', '/timer', { action: 'status' });
  assert.deepEqual(answer, { status: 500, setCookie: null, ok: false, say: 'Something went wrong. Try again.' });
  assert.equal(logged.mock.callCount(), 1);
  assert.ok(!String(logged.mock.calls[0].arguments[0].stack).includes(secret));
});

test('if the app changes the session at the same moment, the answer is from what’s there now', async () => {
  const { call, key, secret } = await connected();
  const [{ user_id: user }] = await db.query('SELECT user_id FROM device_keys WHERE id = $1', [key.id]);
  // Does `change` in the app just after the timer has looked for a running session.
  const during = async (change, action, fields) => {
    let done = false;
    const racing = {
      ...db,
      query: async (text, params) => {
        const rows = await db.query(text, params);
        if (!done && /ended_at IS NULL$/.test(text) && params[0] === user) { done = true; await change(); }
        return rows;
      },
    };
    const { status, state, say } = await bearer(secret, await serve(racing))('POST', '/timer', { action, day: today(), ...fields });
    assert.ok(done);
    return [status, state, say];
  };
  const start = () => call('POST', '/sessions', { day: today() });
  assert.deepEqual(await during(start, 'start'), [200, 'running', 'Already practicing, for less than a minute.']);
  const [{ id }] = await sessionsOf(call);
  assert.deepEqual(await during(() => call('POST', `/sessions/${id}/finish`), 'finish'), [200, 'idle', 'Nothing is running.']);
  const { session } = await start();
  assert.deepEqual(await during(() => call('DELETE', `/sessions/${session.id}`), 'hold'), [200, 'idle', 'Nothing is running.']);

  // A move that the app gets in front of: by resuming, and by finishing.
  const { session: next } = await start();
  const { session: paused } = await call('POST', `/sessions/${next.id}/pause`);
  const from = paused.pauses[0].startedAt;
  const move = { from, to: from - 1 };
  await new Promise((resolve) => setTimeout(resolve, 5)); // so that the resume is later than the pause
  assert.deepEqual(await during(() => call('POST', `/sessions/${next.id}/resume`), 'move', move),
    [200, 'running', 'Nothing was moved, because you’ve paused or resumed since. Less than a minute so far.']);
  const saved = (await call('POST', `/sessions/${next.id}/pause`)).session;
  const last = saved.pauses.at(-1).startedAt;
  assert.deepEqual(await during(() => call('POST', `/sessions/${next.id}/finish`), 'move', { from: last, to: last - 1 }),
    [200, 'idle', 'Nothing is running.']);
  assert.equal((await sessionsOf(call)).find((s) => s.id === next.id).pauses.at(-1).startedAt, last);
});

test('the same command several times at once does it once', async () => {
  const { call, timer } = await connected();
  for (const action of ['start', 'hold', 'continue', 'finish']) {
    const answers = await Promise.all(Array.from({ length: 5 }, () => timer(action)));
    assert.deepEqual(answers.map((a) => a.status), Array(5).fill(200), action);
  }
  const sessions = await sessionsOf(call);
  assert.deepEqual([sessions.length, sessions[0].pauses.length], [1, 1]);
});

// Finds the routes in the app itself, so one that's added later is tried too.
function routes() {
  const found = [];
  const walk = (stack, prefix) => {
    for (const { route, handle } of stack) {
      if (route) for (const method of Object.keys(route.methods)) found.push([method.toUpperCase(), prefix + route.path]);
      else if (handle.stack) walk(handle.stack, prefix);
    }
  };
  walk(createApp(db, { googleClientId: 'x' }).router.stack, '');
  return found.filter(([, path]) => path !== '/'); // that one is the timer's own
}

test('a key gets nowhere on any other route', async () => {
  const { call, key, secret } = await connected();
  const { session } = await call('POST', '/sessions', { day: today() });
  await call('PATCH', `/sessions/${session.id}`, { notes: 'private' });
  const state = async () => [await sessionsOf(call), (await call('GET', '/sessions')).books, (await call('GET', '/keys')).keys];
  const before = await state();

  const open = ['/me', '/register', '/google', '/login', '/logout']; // they're for people who aren't logged in
  const tried = routes();
  assert.ok(tried.length >= 20 && tried.some(([method, path]) => method === 'DELETE' && path === '/keys/:keyId'));
  for (const [method, path] of tried) {
    const url = path.replace(':id', session.id).replace(':bookId', session.bookId).replace(':keyId', key.id);
    // As the timer takes it, and in place of a login cookie.
    for (const headers of [{ authorization: `Bearer ${secret}` }, { cookie: `practice_login=${secret}` }]) {
      const body = method === 'GET' ? undefined : { name: 'Mine', day: today(), notes: 'changed' };
      const answer = await connect(base, headers)(method, url, body);
      if (path === '/me') assert.equal(answer.handle, null);
      else if (open.includes(path)) assert.ok(!answer.setCookie?.match(/practice_login=[^;]/), path);
      else assert.equal(answer.status, 401, `${method} ${path}`);
    }
  }
  assert.deepEqual(await state(), before);

  const { status, setCookie, ...answer } = await bearer(secret)('POST', '/timer', { action: 'status' });
  assert.deepEqual(Object.keys(answer).sort(), ['now', 'ok', 'say', 'session', 'state']);
});

test('a login is not a key', async () => {
  const { call } = await connected();
  const { setCookie } = await connect(base)('POST', '/login', { handle: 'clara', password: 'long enough' });
  const token = setCookie.split(';')[0].split('=')[1];
  const say = 'This device isn’t connected. Connect it again in Practice Log.';
  for (const attempt of [call, bearer(token)]) {
    const { status, say: said } = await attempt('POST', '/timer', { action: 'start', day: today() });
    assert.deepEqual([status, said], [401, say]);
  }
  assert.deepEqual(await sessionsOf(call), []);
});

test('the last pause or resume moves earlier, as far as the change before it', async () => {
  const wait = clock();
  const { call, says } = await connected();
  const start = Date.now();
  const at = (minutes) => start + minutes * MIN;
  const move = async (from, to, state, say, played, pauses) => {
    const { session } = await says('move', state, say, { from: at(from), to: at(to) });
    assert.deepEqual(session.pauses, pauses.map(([a, b]) => ({ startedAt: at(a), endedAt: b === undefined ? null : at(b) })), say);
    assert.equal(session.practiceMs, played * MIN, say);
  };

  await says('start', 'running', 'Started.');
  wait(12);
  await move(12, 7, 'running', 'There’s no pause to move yet. 12 minutes so far.', 12, []);
  await says('hold', 'held', 'On hold, after 12 minutes.');
  wait(1);
  // The break starts earlier, so less was played. Sent again, it doesn't move again.
  await move(12, 7, 'held', 'Moved 5 minutes earlier. On hold, after 7 minutes.', 7, [[7]]);
  await move(12, 7, 'held', 'It was moved already. On hold, after 7 minutes.', 7, [[7]]);
  await move(7, 2, 'held', 'Moved 5 minutes earlier. On hold, after 2 minutes.', 2, [[2]]);
  await move(2, -3, 'held', 'Moved 2 minutes earlier. On hold, after less than a minute.', 0, [[0]]);
  await move(2, -3, 'held', 'It was moved already. On hold, after less than a minute.', 0, [[0]]);
  await move(0, -5, 'held', 'It can’t go any earlier. On hold, after less than a minute.', 0, [[0]]);

  wait(7); // 20
  await says('continue', 'running', 'Welcome back. That break was 20 minutes.');
  await move(0, -5, 'running', 'Nothing was moved, because you’ve paused or resumed since. Less than a minute so far.', 0, [[0, 20]]);
  wait(10); // 30
  // The break ends earlier, so more was played.
  await move(20, 15, 'running', 'Moved 5 minutes earlier. 15 minutes so far.', 15, [[0, 15]]);
  await says('hold', 'held', 'On hold, after 15 minutes.');
  await move(30, 1, 'held', 'Moved 15 minutes earlier. On hold, after less than a minute.', 0, [[0, 15], [15]]);
  wait(5); // 35
  await says('continue', 'running', 'Welcome back. That break was 20 minutes.');
  await says('finish', 'idle', 'Saved. Less than a minute.');

  // A finished session is out of reach.
  const before = await sessionsOf(call);
  await says('move', 'idle', 'Nothing is running.', { from: at(35), to: at(30) });
  await says('start', 'running', 'Started.');
  await says('move', 'running', 'There’s no pause to move yet. Less than a minute so far.', { from: at(35), to: at(30) });
  assert.deepEqual((await sessionsOf(call)).filter((s) => s.endedAt), before);
});

test('a break of no length counts for nothing, and the break after it is still the last', async () => {
  const wait = clock();
  const { call, says } = await connected();
  const start = Date.now();
  const at = (minutes) => start + minutes * MIN;
  await says('start', 'running', 'Started.');
  wait(10);
  await says('hold', 'held', 'On hold, after 10 minutes.');
  wait(3);
  await says('continue', 'running', 'Welcome back. That break was 3 minutes.');
  await says('move', 'running', 'Moved 3 minutes earlier. 13 minutes so far.', { from: at(13), to: at(8) });
  wait(2);
  await says('hold', 'held', 'On hold, after 15 minutes.');
  await says('move', 'held', 'Moved 5 minutes earlier. On hold, after 10 minutes.', { from: at(15), to: at(10) });
  // Both breaks start at 10 minutes now. The first is stored again after the second, because
  // the database gives rows that tie in the order they're stored.
  const [first] = await db.query('DELETE FROM pauses WHERE ended_at IS NOT NULL RETURNING *');
  await db.exec('VACUUM FULL pauses');
  await db.query('INSERT INTO pauses (id, session_id, started_at, ended_at) OVERRIDING SYSTEM VALUE VALUES ($1, $2, $3, $4)',
    [first.id, first.session_id, first.started_at, first.ended_at]);
  const { session } = await says('status', 'held', 'On hold, after 10 minutes.');
  const both = [{ startedAt: at(10), endedAt: at(10) }, { startedAt: at(10), endedAt: null }];
  assert.deepEqual(session.pauses, both);
  assert.deepEqual((await sessionsOf(call))[0].pauses, both);
  wait(5);
  await says('continue', 'running', 'Welcome back. That break was 10 minutes.');
  await says('move', 'running', 'Moved 5 minutes earlier. 15 minutes so far.', { from: at(20), to: at(15) });
  await says('finish', 'idle', 'Saved. 15 minutes.');
});

test('a move needs both times, and can’t go later', async () => {
  const { timer, says } = await connected();
  await says('start', 'running', 'Started.');
  const { session } = await says('hold', 'held', 'On hold, after less than a minute.');
  const from = session.pauses[0].startedAt;
  const times = 'I need the time of the pause or resume, and the time to move it to.';
  const later = 'A pause or resume can only be moved earlier.';
  for (const [fields, say] of [
    [{}, times], [{ from }, times], [{ to: from }, times], [{ from: String(from), to: from - 1 }, times],
    [{ from, to: from - 0.5 }, times], [{ from, to: null }, times], [{ from, to: -1e300 }, times],
    [{ from, to: from }, later], [{ from, to: from + MIN }, later],
  ]) {
    assert.deepEqual(await timer('move', fields), { status: 400, setCookie: null, ok: false, say });
  }
  assert.deepEqual((await timer('status')).session.pauses, session.pauses);
});

test('the same move from several devices at once moves it once, and never someone else’s', async () => {
  const wait = clock();
  const clara = await connected('clara');
  const robert = await connected('robert');
  for (const { says } of [clara, robert]) await says('start', 'running', 'Started.');
  wait(30);
  const from = Date.now();
  for (const { says } of [clara, robert]) await says('hold', 'held', 'On hold, after 30 minutes.');
  const answers = await Promise.all(Array.from({ length: 5 }, () => clara.timer('move', { from, to: from - 5 * MIN })));
  assert.deepEqual(answers.map((a) => a.say).sort(), [
    ...Array(4).fill('It was moved already. On hold, after 25 minutes.'), 'Moved 5 minutes earlier. On hold, after 25 minutes.',
  ]);
  await robert.says('status', 'held', 'On hold, after 30 minutes.');
});

test('a missing, wrong or removed key is told to connect again', async () => {
  const { call, key, secret, says } = await connected();
  const refused = async (headers) => {
    const { status, ok, say } = await connect(base, headers)('POST', '/timer', { action: 'status' });
    assert.deepEqual([status, ok, say], [401, false, 'This device isn’t connected. Connect it again in Practice Log.']);
  };
  for (const authorization of ['', 'Bearer', 'Bearer x', `Bearer pl_${'a'.repeat(43)}`, `Basic ${secret}`, secret, `Bearer ${secret}x`]) {
    await refused({ authorization });
  }
  await refused({});
  await says('status', 'idle', 'Nothing is running.');
  assert.equal((await call('DELETE', `/keys/${key.id}`)).status, 204);
  await refused({ authorization: `Bearer ${secret}` });
});

test('wrong keys are limited by address, and a good key still works there', async () => {
  const { secret } = await connected();
  const url = await serve(db, { trustProxy: true });
  const from = (address, key) => bearer(key, url, { 'x-forwarded-for': address })('POST', '/timer', { action: 'status' });
  const wrong = `pl_${'a'.repeat(43)}`;
  for (let i = 0; i < 10; i++) assert.equal((await from('192.0.2.1', wrong)).status, 401);
  const { status, say } = await from('192.0.2.1', wrong);
  assert.deepEqual([status, say], [429, 'Too many tries with a key that doesn’t work. Connect this device again in Practice Log.']);
  assert.equal((await from('192.0.2.1', secret)).status, 200);
  assert.equal((await from('192.0.2.2', wrong)).status, 401);
});

test('keys can be added, listed, renamed and removed, and are shown once', async () => {
  const wait = clock();
  const call = await member();
  assert.deepEqual((await call('GET', '/keys')).keys, []);
  const { status, key, secret } = await call('POST', '/keys', { name: '  My   Siri ' });
  assert.equal(status, 201);
  assert.match(secret, /^pl_[\w-]{43}$/);
  assert.deepEqual(key, { id: key.id, name: 'My Siri', kind: 'timer', createdAt: Date.now(), lastUsedAt: null });
  wait(1);
  await bearer(secret)('POST', '/timer', { action: 'status' });
  const used = { ...key, lastUsedAt: Date.now() };
  assert.deepEqual((await call('GET', '/keys')).keys, [used]);
  assert.deepEqual((await call('PATCH', `/keys/${key.id}`, { name: 'Phone' })).key, { ...used, name: 'Phone' });
  assert.ok(!JSON.stringify(await db.query('SELECT * FROM device_keys')).includes(secret.slice(3)));

  for (const name of [undefined, null, 7, '', ' \u200b', 'x'.repeat(61)]) {
    assert.equal((await call('POST', '/keys', { name })).status, 400);
    assert.equal((await call('PATCH', `/keys/${key.id}`, { name })).status, 400);
  }
  assert.equal((await call('DELETE', `/keys/${key.id}`)).status, 204);
  assert.equal((await call('DELETE', `/keys/${key.id}`)).status, 404);
  assert.deepEqual((await call('GET', '/keys')).keys, []);
});

test('a person can have ten keys, however many they ask for at once', async () => {
  const call = await member();
  const answers = await Promise.all(Array.from({ length: 13 }, () => call('POST', '/keys', { name: 'Siri' })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [...Array(10).fill(201), ...Array(3).fill(409)]);
  assert.equal((await (await member('robert'))('POST', '/keys', { name: 'Siri' })).status, 201);
});

test('a key only affects its own person, and someone else’s looks like it doesn’t exist', async () => {
  const clara = await connected('clara');
  const robert = await connected('robert');
  await clara.says('start', 'running', 'Started.');
  await robert.says('finish', 'idle', 'Nothing is running.');
  await robert.says('start', 'running', 'Started.');
  await clara.says('finish', 'idle', 'Saved. Less than a minute.');
  await robert.says('status', 'running', 'Practicing, for less than a minute.');

  for (const id of [robert.key.id, 0, '1abc', '99999999999999999999']) {
    assert.equal((await clara.call('PATCH', `/keys/${id}`, { name: 'Mine' })).status, 404);
    assert.equal((await clara.call('DELETE', `/keys/${id}`)).status, 404);
  }
  assert.deepEqual((await clara.call('GET', '/keys')).keys.map((k) => k.id), [clara.key.id]);
  assert.deepEqual((await robert.call('GET', '/keys')).keys.map((k) => k.name), ['Siri']);
});

// What only a key of the kind 'totals' gets.
const EXTRAS = ['journals', 'next', 'totals'];
const monday = (day) => { const d = new Date(day); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
const later = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

test('a key only gets the kind that was asked for, and keeps it', async () => {
  const call = await member();
  const kindOf = async (fields) => (await call('POST', '/keys', { name: 'Stand', ...fields })).key?.kind;
  assert.equal(await kindOf({}), 'timer');
  assert.equal(await kindOf({ kind: 'timer' }), 'timer');
  assert.equal(await kindOf({ kind: 'totals' }), 'totals');
  for (const kind of [null, '', true, 'all', ['totals'], 'constructor']) {
    assert.equal((await call('POST', '/keys', { name: 'Stand', kind })).status, 400);
  }
  const { keys } = await call('GET', '/keys');
  assert.deepEqual(keys.map((k) => k.kind), ['timer', 'timer', 'totals']);
  assert.equal((await call('PATCH', `/keys/${keys[0].id}`, { name: 'Stand', kind: 'totals' })).key.kind, 'timer');
});

test('a key for only the timer gets no totals and no journals, whatever it sends', async () => {
  const { call, timer } = await connected();
  const { book } = await call('POST', '/books', { name: 'Quartet', instruments: ['Cello'] });
  await call('POST', '/books', { name: 'Choir' });
  const refused = await timer('start', { journalId: book.id });
  assert.deepEqual([refused.status, refused.say],
    [403, 'This device can’t choose a journal. To let it, remove it in Practice Log and add it again.']);
  assert.deepEqual(await sessionsOf(call), []);
  for (const action of ['status', 'start', 'start', 'status', 'hold', 'hold', 'continue', 'continue', 'finish', 'finish', 'status']) {
    const { status, setCookie, ...answer } = await timer(action, { kind: 'totals', instrument: 'Cello', journalId: '' });
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(answer).sort(), ['now', 'ok', 'say', 'session', 'state'], action);
    assert.doesNotMatch(JSON.stringify(answer), /Choir/);
  }
  await timer('start');
  const [{ startedAt: from }] = (await timer('hold')).session.pauses;
  const { status, setCookie, ...moved } = await timer('move', { from, to: from - MIN });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(moved).sort(), ['now', 'ok', 'say', 'session', 'state']);
});

test('a journal that’s gone is looked for once', async () => {
  const { secret } = await connected('clara', 'totals');
  let reads = 0;
  const query = (text, params) => {
    if (/json_agg/.test(text)) reads++;
    return db.query(text, params);
  };
  const { status } = await bearer(secret, await serve({ ...db, query }))('POST', '/timer', { action: 'start', day: today(), journalId: 999_999 });
  assert.deepEqual([status, reads], [404, 1]);
});

test('the other kind gets the week’s totals and the journals in every answer, and nothing else', async () => {
  const wait = clock();
  const { call, timer } = await connected('clara', 'totals');
  const [{ id: first }] = (await call('GET', '/sessions')).books;
  await call('PATCH', `/books/${first}`, { name: 'Lessons', instruments: ['Viola'] });
  const { book } = await call('POST', '/books', { name: 'Quartet', instruments: ['Cello', 'Violin'] });
  const robert = await connected('robert');
  await robert.call('POST', '/books', { name: 'Not hers' });
  await robert.says('start', 'running', 'Started. Not hers.');
  wait(9);
  await robert.says('finish', 'idle', 'Saved. 9 minutes.');

  const day = today();
  const check = async (action, minutes, next, fields) => {
    const { status, setCookie, ...answer } = await timer(action, fields);
    assert.equal(status, 200, action);
    assert.deepEqual(Object.keys(answer).sort(), ['now', 'ok', 'say', 'session', 'state', ...EXTRAS].sort());
    assert.deepEqual(answer.journals,
      [{ id: first, name: 'Lessons', instruments: ['Viola'] }, { id: book.id, name: 'Quartet', instruments: ['Cello', 'Violin'] }]);
    assert.deepEqual(answer.next, next, action);
    assert.equal(answer.totals.today, minutes * MIN, action);
    assert.deepEqual(answer.totals.week, Array.from({ length: 7 }, (_, i) => {
      const date = later(monday(day), i);
      return { day: date, practiceMs: date === day ? minutes * MIN : 0 };
    }));
  };
  const cello = { journalId: book.id, instrument: 'Cello' };
  const viola = { journalId: first, instrument: 'Viola' };
  const on = (fields) => ({ day, ...fields });
  await check('status', 0, cello, on());
  await check('start', 0, viola, on({ journalId: first })); // what it started on is what's next, in the same answer
  const [running] = await sessionsOf(call);
  await call('PATCH', `/sessions/${running.id}`, { notes: 'private' });
  wait(20);
  await check('start', 0, viola, on({ journalId: book.id })); // already running, and not counted yet
  await check('hold', 0, viola, on());
  wait(5);
  await check('continue', 0, viola, on());
  await check('move', 0, viola, on({ from: Date.now(), to: Date.now() - 2 * MIN }));
  wait(10);
  await check('finish', 32, viola, on());
  await check('finish', 32, viola, on());
  // Break time added in the app counts too.
  await call('PATCH', `/sessions/${running.id}`, { breakMs: 4 * MIN });
  await check('status', 28, viola, on());
  assert.doesNotMatch(JSON.stringify(await timer('status')), /private|Not hers|clara/);
});

test('the totals are those of Stats, for each day of the week and each week', async () => {
  const { call, timer } = await connected('clara', 'totals');
  const { book } = await call('POST', '/books', { name: 'Quartet' });
  // Three weeks of finished sessions with pauses and break time, from numbers that look random.
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const [{ id: user }] = await db.query('SELECT id FROM users');
  const newest = Date.now() - 2 * DAY;
  for (let i = 0; i < 80; i++) {
    const startedAt = newest - random(21 * DAY);
    const minutes = 20 + random(100);
    const [{ id }] = await db.query(`
      INSERT INTO sessions (user_id, day, started_at, ended_at, break_ms, book_id, type)
      VALUES ($1, $2, $3, $4, $5, $6, 'rehearsal') RETURNING id
    `, [user, new Date(startedAt + (random(25) - 11) * 60 * MIN).toISOString().slice(0, 10), startedAt, startedAt + minutes * MIN + random(MIN),
      random(3) ? 0 : random(12) * MIN, random(2) ? book.id : null]);
    for (let p = 0; p < random(3); p++) {
      await db.query('INSERT INTO pauses (session_id, started_at, ended_at) VALUES ($1, $2, $3)', [id, startedAt + p * 5 * MIN, startedAt + (p * 5 + 1 + random(4)) * MIN]);
    }
  }
  const stats = totalsByDay(await sessionsOf(call));
  const real = Date.now();
  let counted = 0;
  for (let ago = 0; ago < 24; ago++) {
    mock.timers.enable({ apis: ['Date'], now: real - ago * DAY });
    const day = today();
    const { totals } = await timer('status', { day });
    assert.equal(totals.today, stats.get(day) ?? 0, day);
    assert.deepEqual(totals.week, Array.from({ length: 7 }, (_, i) => later(monday(day), i))
      .map((date) => ({ day: date, practiceMs: stats.get(date) ?? 0 })), day);
    counted += totals.today;
    mock.timers.reset();
  }
  assert.ok(counted > 0);
});

test('the day is the device’s own, and a wrong one stops only the totals', async () => {
  const wait = clock();
  const { call, timer } = await connected('clara', 'totals');
  const utc = today();
  const day = later(utc, 1); // already tomorrow there
  const started = await timer('start', { day });
  assert.deepEqual([started.state, started.totals.today], ['running', 0]);
  wait(12);
  for (const wrong of [undefined, null, '', 'today', '2020-01-01', [day], 5]) {
    const { status, totals, journals, next } = await timer('status', { day: wrong });
    assert.deepEqual([status, totals, journals.length, next.instrument], [200, null, 1, null], String(wrong));
  }
  assert.deepEqual([(await timer('hold', { day: 'x' })).state, (await timer('continue', { day: 'x' })).state], ['held', 'running']);
  const { state, session, totals } = await timer('finish', { day: 'x' });
  assert.deepEqual([state, session.practiceMs, totals], ['idle', 12 * MIN, null]);
  assert.equal((await timer('status', { day })).totals.today, 12 * MIN);
  assert.equal((await timer('status', { day: utc })).totals.today, 0);
  assert.equal((await timer('start', { day: '2020-01-01' })).status, 400);
  assert.equal((await sessionsOf(call)).length, 1);
});

test('a device can start in a journal and instrument it names, but not in someone else’s', async () => {
  const { call, timer } = await connected('clara', 'totals');
  const [{ id: first }] = (await call('GET', '/sessions')).books;
  await call('PATCH', `/books/${first}`, { name: 'Same', instruments: ['Viola', 'Violin'] });
  const { book: twin } = await call('POST', '/books', { name: 'Same', instruments: ['Viola', 'Cello'] });
  const { book: empty } = await call('POST', '/books', { name: 'Choir' });
  const startsOn = async (fields, bookId, instrument) => {
    assert.equal((await timer('start', fields)).state, 'running');
    const [session] = await sessionsOf(call);
    assert.deepEqual([session.bookId, session.instrument], [bookId, instrument]);
    await timer('finish');
  };
  await startsOn({ journalId: twin.id }, twin.id, 'Viola');
  await startsOn({ journalId: twin.id, instrument: 'cello' }, twin.id, 'Cello');
  await startsOn({ journalId: first, instrument: 'Viola' }, first, 'Viola');
  await startsOn({ journalId: twin.id, instrument: '' }, twin.id, 'Cello'); // the one played last there
  await startsOn({ journalId: empty.id }, empty.id, null);
  await startsOn({ journalId: null }, empty.id, null);

  const robert = await connected('robert', 'totals');
  const [{ id: his }] = (await robert.call('GET', '/sessions')).books;
  const before = await sessionsOf(call);
  for (const journalId of [his, 999_999, 0, -1, 1.5, String(first), 'x', [first], {}, true, false]) {
    const { status, ok, say, journals } = await timer('start', { journalId });
    assert.deepEqual([status, ok, say, journals], [404, false, 'That journal no longer exists.', undefined], String(journalId));
  }
  const { status, say } = await timer('start', { journalId: first, instrument: 'Cello' });
  assert.deepEqual([status, say], [400, 'I can’t find Cello in Same.']);
  assert.deepEqual(await sessionsOf(call), before);
  assert.deepEqual(await sessionsOf(robert.call), []);
});

test('if the totals can’t be read, nothing has been changed', async (t) => {
  const { call, secret } = await connected('clara', 'totals');
  await call('POST', '/sessions', { day: today() });
  t.mock.method(console, 'error', () => {});
  const query = async (text, params) => {
    if (/json_agg/.test(text)) throw new Error('cut off');
    return db.query(text, params);
  };
  const { status } = await bearer(secret, await serve({ ...db, query }))('POST', '/timer', { action: 'finish', day: today() });
  assert.equal(status, 500);
  assert.equal((await sessionsOf(call))[0].endedAt, null);
});

test('keys from before there were kinds, and from the version still running, are only for the timer', async () => {
  const old = await database({ migrated: false });
  await migrate(old, MIGRATIONS.slice(0, 5));
  await old.query("INSERT INTO users (handle, created_at) VALUES ('clara', 0)");
  const add = (secret) => old.query('INSERT INTO device_keys (user_id, name, key_hash, created_at) VALUES (1, $1, $2, 0)',
    ['Siri', tokenHash(secret)]);
  const secrets = ['a', 'b'].map((c) => `pl_${c.repeat(43)}`);
  await add(secrets[0]);
  const before = await old.query('SELECT * FROM device_keys');
  assert.equal(await migrate(old, MIGRATIONS.slice(0, 6)), 1);
  assert.deepEqual(await old.query('SELECT id, user_id, name, key_hash, created_at, last_used_at FROM device_keys'), before);
  await add(secrets[1]);
  const url = await serve(old);
  for (const secret of secrets) {
    const answer = await bearer(secret, url)('POST', '/timer', { action: 'status', day: today() });
    assert.equal(answer.status, 200);
    assert.ok(EXTRAS.every((name) => !(name in answer)));
  }
});

test('adding keys to the database changes nothing that’s there', async () => {
  const old = await database({ migrated: false });
  await migrate(old, MIGRATIONS.slice(0, 4));
  const tables = async () => Object.fromEntries(await Promise.all(['users', 'books', 'sessions'].map(async (name) =>
    [name, await old.query(`SELECT * FROM ${name}`)])));
  await old.query("INSERT INTO users (handle, created_at) VALUES ('clara', 0)");
  await old.query("INSERT INTO sessions (user_id, day, started_at) VALUES (1, '2026-12-01', 1)");
  const before = await tables();
  assert.equal(await migrate(old, MIGRATIONS.slice(0, 5)), 1);
  assert.deepEqual(await tables(), before);
  await old.query("INSERT INTO device_keys (user_id, name, key_hash, created_at) VALUES (1, 'Siri', 'x', 0)");
  await old.query('DELETE FROM users');
  assert.deepEqual(await old.query('SELECT * FROM device_keys'), []);
});

test('resetting a password logs the person out and removes their keys, and nobody else’s', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'practice-log-'));
  t.after(() => rm(folder, { recursive: true }));
  await mkdir(join(folder, 'data'));
  const inFolder = async (use) => {
    const local = await openLocal(join(folder, 'data/postgres'));
    try { return await use(local); } finally { await local.close(); }
  };
  await inFolder(async (local) => {
    await migrate(local);
    await local.exec(`
      INSERT INTO users (handle, created_at) VALUES ('clara', 0), ('robert', 0);
      INSERT INTO logins VALUES ('a', 1, 9), ('b', 2, 9);
      INSERT INTO device_keys (user_id, name, key_hash, created_at) VALUES (1, 'Siri', 'a', 0), (1, 'Stand', 'b', 0), (2, 'Siri', 'c', 0);
    `);
  });
  const { DATABASE_URL, ...env } = process.env;
  const script = fileURLToPath(new URL('../server/reset-password.js', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [script, 'Clara'], { cwd: folder, env });
  assert.match(stdout, /^New password for clara: /);
  await inFolder(async (local) => {
    for (const table of ['logins', 'device_keys']) {
      assert.deepEqual(await local.query(`SELECT user_id FROM ${table}`), [{ user_id: 2 }], table);
    }
  });
});
