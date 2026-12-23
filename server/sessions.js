import { transaction } from './db.js';
import { HttpError } from './errors.js';

const NOTES_MAX = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function listSessions(db, userId) {
  const rows = db.prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at DESC').all(userId);
  const pauses = db.prepare(`
    SELECT pauses.* FROM pauses JOIN sessions ON sessions.id = pauses.session_id
    WHERE sessions.user_id = ? ORDER BY pauses.started_at
  `).all(userId);
  const bySession = Map.groupBy(pauses, (p) => p.session_id);
  return rows.map((row) => toJson(row, bySession.get(row.id) ?? []));
}

export function startSession(db, userId, day) {
  checkDay(day);
  if (db.prepare('SELECT 1 FROM sessions WHERE user_id = ? AND ended_at IS NULL').get(userId)) {
    throw new HttpError(409, 'A practice session is already running.');
  }
  const { lastInsertRowid } = db
    .prepare('INSERT INTO sessions (user_id, day, started_at) VALUES (?, ?, ?)')
    .run(userId, day, Date.now());
  return getSession(db, userId, lastInsertRowid);
}

// Pausing a paused session (a double tap, a second device) changes nothing.
export function pauseSession(db, userId, id) {
  requireRunning(db, userId, id);
  db.prepare('INSERT INTO pauses (session_id, started_at) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .run(id, Date.now());
  return getSession(db, userId, id);
}

export function resumeSession(db, userId, id) {
  requireRunning(db, userId, id);
  closePause(db, id, Date.now());
  return getSession(db, userId, id);
}

export function finishSession(db, userId, id) {
  requireRunning(db, userId, id);
  const now = Date.now();
  transaction(db, () => {
    closePause(db, id, now);
    db.prepare('UPDATE sessions SET ended_at = ? WHERE id = ?').run(now, id);
  });
  return getSession(db, userId, id);
}

export function updateSession(db, userId, id, { notes, breakMs }) {
  const session = getSession(db, userId, id);

  if (notes !== undefined && (typeof notes !== 'string' || notes.length > NOTES_MAX)) {
    throw new HttpError(400, `Notes can be up to ${NOTES_MAX.toLocaleString('en')} characters.`);
  }
  if (breakMs !== undefined) {
    if (!Number.isSafeInteger(breakMs) || breakMs < 0) {
      throw new HttpError(400, 'Break time must be zero or more.');
    }
    if (!session.endedAt) throw new HttpError(409, 'Finish the session before adding break time.');
    const paused = session.pauses.reduce((sum, p) => sum + p.endedAt - p.startedAt, 0);
    if (breakMs > session.endedAt - session.startedAt - paused) {
      throw new HttpError(400, 'Break time can’t be longer than the session.');
    }
  }

  db.prepare('UPDATE sessions SET notes = ?, break_ms = ? WHERE id = ?')
    .run(notes ?? session.notes, breakMs ?? session.breakMs, id);
  return getSession(db, userId, id);
}

export function deleteSession(db, userId, id) {
  getSession(db, userId, id);
  db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
}

// Someone else's session looks the same as one that doesn't exist.
function getSession(db, userId, id) {
  const row = db.prepare('SELECT * FROM sessions WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw new HttpError(404, 'That session no longer exists.');
  const pauses = db.prepare('SELECT * FROM pauses WHERE session_id = ? ORDER BY started_at').all(id);
  return toJson(row, pauses);
}

function requireRunning(db, userId, id) {
  if (getSession(db, userId, id).endedAt) {
    throw new HttpError(409, 'That session has already finished.');
  }
}

function closePause(db, id, now) {
  db.prepare('UPDATE pauses SET ended_at = ? WHERE session_id = ? AND ended_at IS NULL').run(now, id);
}

// The browser sends its local date; time zones put that within a day of UTC's.
function checkDay(day) {
  const time = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  if (!(Math.abs(time - today) <= DAY_MS)) {
    throw new HttpError(400, 'Your device’s date looks wrong. Check it and try again.');
  }
}

const toJson = (row, pauses) => ({
  id: row.id,
  day: row.day,
  startedAt: row.started_at,
  endedAt: row.ended_at,
  breakMs: row.break_ms,
  notes: row.notes,
  pauses: pauses.map((p) => ({ startedAt: p.started_at, endedAt: p.ended_at })),
});
