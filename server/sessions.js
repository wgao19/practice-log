import { HttpError } from './errors.js';

// What each is called on screen is in public/js/types.js.
export const TYPES = ['practice', 'lesson', 'rehearsal', 'performance'];
const NOTES_MAX = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function listSessions(db, userId) {
  const [rows, pauses] = await Promise.all([
    db.query('SELECT * FROM sessions WHERE user_id = $1 ORDER BY started_at DESC', [userId]),
    db.query(`
      SELECT pauses.* FROM pauses JOIN sessions ON sessions.id = pauses.session_id
      WHERE sessions.user_id = $1 ORDER BY pauses.started_at
    `, [userId]),
  ]);
  const bySession = Map.groupBy(pauses, (p) => p.session_id);
  return rows.map((row) => toJson(row, bySession.get(row.id) ?? []));
}

export async function startSession(db, userId, { day, type = 'practice' }) {
  checkDay(day);
  checkType(type);
  const [row] = await db.query(`
    INSERT INTO sessions (user_id, day, started_at, type) VALUES ($1, $2, $3, $4)
    ON CONFLICT (user_id) WHERE ended_at IS NULL DO NOTHING RETURNING *
  `, [userId, day, Date.now(), type]);
  if (!row) throw new HttpError(409, 'A session is already running.');
  return toJson(row, []);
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

export async function updateSession(db, userId, id, { notes, breakMs, type }) {
  if (type !== undefined) checkType(type);
  if (notes !== undefined && (typeof notes !== 'string' || notes.length > NOTES_MAX)) {
    throw new HttpError(400, `Notes can be up to ${NOTES_MAX.toLocaleString('en')} characters.`);
  }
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
  // Only what was sent is changed. Postgres can't store NUL characters.
  await db.query(`
    UPDATE sessions SET notes = COALESCE($1, notes), break_ms = COALESCE($2, break_ms),
      type = COALESCE($3, type)
    WHERE id = $4 AND user_id = $5
  `, [notes?.replaceAll('\0', '') ?? null, breakMs ?? null, type ?? null, id, userId]);
  return getSession(db, userId, id);
}

export async function deleteSession(db, userId, id) {
  const gone = await db.query('DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  if (!gone.length) throw notFound();
}

// Someone else's session looks the same as one that doesn't exist.
const notFound = () => new HttpError(404, 'That session no longer exists.');

async function getSession(db, userId, id) {
  const [row] = await db.query('SELECT * FROM sessions WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!row) throw notFound();
  return toJson(row, await db.query('SELECT * FROM pauses WHERE session_id = $1 ORDER BY started_at', [id]));
}

// Locks the session, so a pause and a finish at the same moment happen in turn.
function changeRunning(db, userId, id, change) {
  return db.transaction(async (tx) => {
    const [row] = await tx.query(
      'SELECT ended_at FROM sessions WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId]);
    if (!row) throw notFound();
    if (row.ended_at) throw new HttpError(409, 'That session has already finished.');
    await change(tx, Date.now());
    return getSession(tx, userId, id);
  });
}

const closePause = (tx, id, now) =>
  tx.query('UPDATE pauses SET ended_at = $1 WHERE session_id = $2 AND ended_at IS NULL', [now, id]);

// The browser sends its local date; time zones put that within a day of UTC's.
function checkDay(day) {
  const time = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  if (!(Math.abs(time - today) <= DAY_MS)) {
    throw new HttpError(400, 'Your device’s date looks wrong. Check it and try again.');
  }
}

function checkType(type) {
  if (!TYPES.includes(type)) throw new HttpError(400, 'Choose practice, lesson, rehearsal or performance.');
}

const toJson = (row, pauses) => ({
  id: row.id,
  type: row.type,
  day: row.day,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  breakMs: row.break_ms,
  notes: row.notes,
  pauses: pauses.map((p) => ({ startedAt: p.started_at, endedAt: p.ended_at })),
});
