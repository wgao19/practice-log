import { BOOK_OF_SESSION, chooseBook, lockPerson, noBook } from './books.js';
import { HttpError } from './errors.js';

// What each is called on screen is in public/js/types.js.
export const TYPES = ['practice', 'lesson', 'rehearsal', 'performance'];
const NOTES_MAX = 20_000;
export const IMPORT_MAX = 500; // PART_MAX in public/js/store.js is the same
const MOVE_MAX = 10_000; // their ids fit in the size of request that app.js takes
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// A break of no length starts at the same moment as one that follows it straight away.
const IN_ORDER = 'pauses.started_at, pauses.id';

const COLUMNS = `sessions.*, ${BOOK_OF_SESSION} AS in_book`;

export async function listSessions(db, userId) {
  const [rows, pauses] = await Promise.all([
    db.query(`SELECT ${COLUMNS} FROM sessions WHERE user_id = $1 ORDER BY started_at DESC`, [userId]),
    db.query(`
      SELECT pauses.* FROM pauses JOIN sessions ON sessions.id = pauses.session_id
      WHERE sessions.user_id = $1 ORDER BY ${IN_ORDER}
    `, [userId]),
  ]);
  const bySession = Map.groupBy(pauses, (p) => p.session_id);
  return rows.map((row) => toJson(row, bySession.get(row.id) ?? []));
}

/** The session being timed, if there is one. */
export async function runningSession(db, userId) {
  const [row] = await db.query(`SELECT ${COLUMNS} FROM sessions WHERE user_id = $1 AND ended_at IS NULL`, [userId]);
  return row && toJson(row, await db.query(`SELECT * FROM pauses WHERE session_id = $1 ORDER BY ${IN_ORDER}`, [row.id]));
}

/** Each journal and instrument played, latest first: all that `lastUsed` in public/js/recording.js looks at. */
export async function lastPlayed(db, userId) {
  const rows = await db.query(`
    SELECT ${BOOK_OF_SESSION} AS in_book, instrument, max(started_at) AS last FROM sessions
    WHERE user_id = $1 GROUP BY in_book, instrument ORDER BY last DESC
  `, [userId]);
  return rows.map((row) => ({ bookId: row.in_book, instrument: row.instrument, startedAt: row.last }));
}

/**
 * The finished sessions of the days `from` to `to`, both included, with only what adding up their
 * time needs. It's one query, so a session that's being finished can't come without its last break.
 */
export async function finishedBetween(db, userId, from, to) {
  const rows = await db.query(`
    SELECT id, day, started_at, ended_at, break_ms, COALESCE((
      SELECT json_agg(json_build_object('startedAt', pauses.started_at, 'endedAt', pauses.ended_at))
      FROM pauses WHERE pauses.session_id = sessions.id), '[]') AS pauses
    FROM sessions WHERE user_id = $1 AND day BETWEEN $2 AND $3 AND ended_at IS NOT NULL
  `, [userId, from, to]);
  return rows.map((row) => ({
    id: row.id, day: row.day, startedAt: row.started_at, endedAt: row.ended_at, breakMs: row.break_ms, pauses: row.pauses,
  }));
}

export async function startSession(db, userId, { day, type = 'practice', bookId, instrument }) {
  checkDay(day);
  checkType(type);
  return db.transaction(async (tx) => {
    await lockPerson(tx, userId);
    const book = await chooseBook(tx, userId, { bookId, instrument });
    const [row] = await tx.query(`
      INSERT INTO sessions (user_id, day, started_at, type, book_id, instrument) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (user_id) WHERE ended_at IS NULL DO NOTHING RETURNING ${COLUMNS}
    `, [userId, day, Date.now(), type, book.bookId, book.instrument]);
    if (!row) throw new HttpError(409, 'A session is already running.');
    return toJson(row, []);
  });
}

/** Adds a session that wasn't timed. The browser works out `day` and the times from what was typed. */
export async function addPastSession(db, userId, {
  day, startedAt, endedAt, notes = '', type = 'practice', bookId, instrument,
}) {
  checkType(type);
  checkNotes(notes);
  checkPastTimes(day, startedAt, endedAt);
  return db.transaction(async (tx) => {
    // One at a time for each person, so a request sent twice adds one session.
    await lockPerson(tx, userId);
    const book = await chooseBook(tx, userId, { bookId, instrument });
    const [same] = await tx.query(
      'SELECT id FROM sessions WHERE user_id = $1 AND started_at = $2 AND ended_at = $3', [userId, startedAt, endedAt]);
    if (same) throw new HttpError(409, 'Your journal already has a session with that start time and length.');
    const [row] = await tx.query(`
      INSERT INTO sessions (user_id, day, started_at, ended_at, notes, type, book_id, instrument)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUMNS}
    `, [userId, day, startedAt, endedAt, storable(notes), type, book.bookId, book.instrument]);
    return toJson(row, []);
  });
}

/**
 * Adds many sessions at once, or none, all to one book and for one instrument.
 * Any with the same start and length as one already in the journal is skipped,
 * so sending the same list twice is safe. Returns the ones that were added.
 */
export async function importSessions(db, userId, { sessions, bookId, instrument }) {
  if (!Array.isArray(sessions) || !sessions.length) throw new HttpError(400, 'Choose at least one session to add.');
  if (sessions.length > IMPORT_MAX) throw new HttpError(400, `You can add up to ${IMPORT_MAX} sessions at once.`);
  const rows = new Map();
  for (const session of sessions) {
    const { day, startedAt, endedAt, notes = '', type } = session ?? {};
    checkType(type);
    checkNotes(notes);
    checkPastTimes(day, startedAt, endedAt);
    const key = `${startedAt} ${endedAt}`;
    if (!rows.has(key)) rows.set(key, { day, started_at: startedAt, ended_at: endedAt, notes: storable(notes).toWellFormed(), type });
  }
  return db.transaction(async (tx) => {
    // As in addPastSession: one at a time for each person.
    await lockPerson(tx, userId);
    const book = await chooseBook(tx, userId, { bookId, instrument });
    const added = await tx.query(`
      INSERT INTO sessions (user_id, day, started_at, ended_at, notes, type, book_id, instrument)
      SELECT $1, day, started_at, ended_at, notes, type, $3::bigint, $4::text
      FROM jsonb_to_recordset($2::jsonb)
        AS new(day TEXT, started_at BIGINT, ended_at BIGINT, notes TEXT, type TEXT)
      WHERE NOT EXISTS (
        SELECT 1 FROM sessions old
        WHERE old.user_id = $1 AND old.started_at = new.started_at AND old.ended_at = new.ended_at)
      RETURNING ${COLUMNS}
    `, [userId, JSON.stringify([...rows.values()]), book.bookId, book.instrument]);
    return added.map((row) => toJson(row, []));
  });
}

// Pausing a paused session (a double tap, a second device) changes nothing.
export const pauseSession = (db, userId, id) => changeRunning(db, userId, id, (tx, now) =>
  tx.query('INSERT INTO pauses (session_id, started_at) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, now]));

export const resumeSession = (db, userId, id) => changeRunning(db, userId, id, (tx, now) =>
  closePause(tx, id, now));

export const finishSession = (db, userId, id) => changeRunning(db, userId, id, async (tx, now) => {
  await closePause(tx, id, now);
  await tx.query('UPDATE sessions SET ended_at = $1 WHERE id = $2', [now, id]);
});

/**
 * Moves the running session's last pause or resume earlier, from the time `from` to the time
 * `to`, or as far as the change before it. If the last one isn't at `from`, it was moved
 * already or something newer has happened, and nothing changes. So sending this twice, or from
 * two devices, moves it once. Returns the session, and how far it `moved`.
 */
export async function moveLastChange(db, userId, id, { from, to }) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    throw new HttpError(400, 'I need the time of the pause or resume, and the time to move it to.');
  }
  if (to >= from) throw new HttpError(400, 'A pause or resume can only be moved earlier.');
  let moved = 0;
  const session = await changeRunning(db, userId, id, async (tx, now, { started_at: start }) => {
    const pauses = await tx.query(`SELECT * FROM pauses WHERE session_id = $1 ORDER BY ${IN_ORDER}`, [id]);
    const last = pauses.at(-1);
    if (!last || from !== (last.ended_at ?? last.started_at)) return;
    const resumed = last.ended_at !== null;
    const earliest = resumed ? last.started_at : pauses.at(-2)?.ended_at ?? start;
    const at = Math.max(earliest, to);
    if (at >= from) return;
    await tx.query(`UPDATE pauses SET ${resumed ? 'ended_at' : 'started_at'} = $1 WHERE id = $2`, [at, last.id]);
    moved = from - at;
  });
  return { session, moved };
}

export async function updateSession(db, userId, id, { bookId, instrument, ...fields }) {
  if (bookId === undefined && instrument === undefined) return updateFields(db, userId, id, fields);
  return db.transaction(async (tx) => {
    await lockPerson(tx, userId);
    const book = await chooseBook(tx, userId, { bookId, instrument }, await getSession(tx, userId, id));
    await tx.query('UPDATE sessions SET book_id = $1, instrument = $2 WHERE id = $3 AND user_id = $4',
      [book.bookId, book.instrument, id, userId]);
    return updateFields(tx, userId, id, fields);
  });
}

/**
 * Moves many sessions to one book, or none of them. They get `instrument`, or keep what
 * they have if there isn't one. Nothing else about them changes.
 */
export async function moveSessions(db, userId, { ids, bookId, instrument }) {
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, 'Choose at least one session to move.');
  if (ids.length > MOVE_MAX) throw new HttpError(400, `You can move up to ${MOVE_MAX.toLocaleString('en')} sessions at once.`);
  if (bookId === undefined) throw noBook();
  const wanted = [...new Set(ids)];
  if (!wanted.every((id) => Number.isSafeInteger(id))) throw someGone();
  await db.transaction(async (tx) => {
    await lockPerson(tx, userId);
    const book = await chooseBook(tx, userId, { bookId, instrument });
    // Locked too, so none is finished or deleted before this is done.
    const found = await tx.query(
      'SELECT ended_at FROM sessions WHERE user_id = $1 AND id = ANY($2::bigint[]) FOR UPDATE', [userId, wanted]);
    if (found.length < wanted.length) throw someGone();
    if (found.some((s) => !s.ended_at)) throw new HttpError(409, 'Finish the running session before moving it.');
    await tx.query(`
      UPDATE sessions SET book_id = $1, instrument = COALESCE($2, instrument)
      WHERE user_id = $3 AND id = ANY($4::bigint[])
    `, [book.bookId, book.instrument, userId, wanted]);
  });
}

async function updateFields(db, userId, id, { notes, breakMs, type }) {
  if (type !== undefined) checkType(type);
  if (notes !== undefined) checkNotes(notes);
  if (breakMs !== undefined && (!Number.isSafeInteger(breakMs) || breakMs < 0)) {
    throw new HttpError(400, 'Break time must be zero or more.');
  }
  if (breakMs !== undefined) {
    const session = await getSession(db, userId, id);
    if (!session.endedAt) throw new HttpError(409, 'Finish the session before adding break time.');
    const paused = session.pauses.reduce((sum, p) => sum + p.endedAt - p.startedAt, 0);
    if (breakMs > session.endedAt - session.startedAt - paused) {
      throw new HttpError(400, 'Break time can’t be longer than the session.');
    }
  }
  // Only what was sent is changed.
  await db.query(`
    UPDATE sessions SET notes = COALESCE($1, notes), break_ms = COALESCE($2, break_ms),
      type = COALESCE($3, type)
    WHERE id = $4 AND user_id = $5
  `, [notes === undefined ? null : storable(notes), breakMs ?? null, type ?? null, id, userId]);
  return getSession(db, userId, id);
}

export async function deleteSession(db, userId, id) {
  const gone = await db.query('DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  if (!gone.length) throw notFound();
}

// Someone else's session looks the same as one that doesn't exist.
const notFound = () => new HttpError(404, 'That session no longer exists.');
const someGone = () => new HttpError(404, 'Nothing was moved, because some of those sessions no longer exist. Check the list and try again.');

async function getSession(db, userId, id) {
  const [row] = await db.query(`SELECT ${COLUMNS} FROM sessions WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!row) throw notFound();
  return toJson(row, await db.query(`SELECT * FROM pauses WHERE session_id = $1 ORDER BY ${IN_ORDER}`, [id]));
}

// Locks the session, so a pause and a finish at the same moment happen in turn.
function changeRunning(db, userId, id, change) {
  return db.transaction(async (tx) => {
    const [row] = await tx.query(
      'SELECT started_at, ended_at FROM sessions WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId]);
    if (!row) throw notFound();
    if (row.ended_at) throw new HttpError(409, 'That session has already finished.');
    await change(tx, Date.now(), row);
    return getSession(tx, userId, id);
  });
}

const closePause = (tx, id, now) =>
  tx.query('UPDATE pauses SET ended_at = $1 WHERE session_id = $2 AND ended_at IS NULL', [now, id]);

// The browser sends its local date; time zones put that within a day of UTC's.
export const isAboutToday = (day) =>
  [-1, 0, 1].some((n) => new Date(Date.now() + n * DAY_MS).toISOString().slice(0, 10) === day);

function checkDay(day) {
  if (!isAboutToday(day)) throw new HttpError(400, 'Your device’s date looks wrong. Check it and try again.');
}

// A start belongs to the date it had somewhere on Earth: UTC-12 to UTC+14.
function checkPastTimes(day, startedAt, endedAt) {
  if (!Number.isSafeInteger(startedAt) || !Number.isSafeInteger(endedAt)) {
    throw new HttpError(400, 'Enter a date, start time and length.');
  }
  if (startedAt < 0) throw new HttpError(400, 'That date is too long ago. Check the year.');
  if (endedAt <= startedAt) throw new HttpError(400, 'Enter how long the session was.');
  if (endedAt - startedAt > DAY_MS) throw new HttpError(400, 'A session can be up to 24 hours long.');
  if (endedAt > Date.now()) {
    throw new HttpError(400, 'That session would end in the future. Check the date, start time and length.');
  }
  const possible = [-12, 14].map((hours) => new Date(startedAt + hours * HOUR_MS).toISOString().slice(0, 10));
  const real = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && new Date(Date.parse(day) || 0).toISOString().startsWith(day);
  if (!real || day < possible[0] || day > possible[1]) {
    throw new HttpError(400, 'The date and start time don’t match. Check them and try again.');
  }
}

function checkNotes(notes) {
  if (typeof notes !== 'string' || notes.length > NOTES_MAX) {
    throw new HttpError(400, `Notes can be up to ${NOTES_MAX.toLocaleString('en')} characters.`);
  }
}

// Postgres can't store NUL characters.
const storable = (notes) => notes.replaceAll('\0', '');

function checkType(type) {
  if (!TYPES.includes(type)) throw new HttpError(400, 'Choose practice, lesson, rehearsal or performance.');
}

const toJson = (row, pauses) => ({
  id: row.id,
  bookId: row.in_book,
  instrument: row.instrument,
  type: row.type,
  day: row.day,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  breakMs: row.break_ms,
  notes: row.notes,
  pauses: pauses.map((p) => ({ startedAt: p.started_at, endedAt: p.ended_at })),
});
