import { hashPassword } from './auth.js';

export const SAMPLE_LOGIN = { handle: 'sample', password: 'practice-log' };

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const DAYS = 150;

const NOTES = [
  'Three-octave scales in G and C minor, slow bows. Shifts are cleaner when the thumb moves first.',
  '',
  'Bach, Allemande: worked backwards from the double bar. Memory still slips at the start of the second half.',
  'Orchestra parts. Dvořák 8, first movement at 92.\n\nNext time: bow distribution in the long phrase, and count the rests out loud.',
  '',
  'Tired today, so long tones and sight-reading only.',
  'Brahms second movement with the lower fingering. It sounds warmer. Keep it.',
  '',
  'Ran the whole programme without stopping. Intonation held up; the last page rushes.',
];

// Chosen to suit the note at the same place in the list.
function typeOf(n) {
  if (n % NOTES.length === 3) return 'rehearsal';
  if (n % NOTES.length === 6) return 'lesson';
  return n % (NOTES.length * 4) === 8 ? 'performance' : 'practice';
}

// Rehearsals and performances go in a second book. The rest have no book or
// instrument, like everything logged before books existed.
const ORCHESTRA = { name: 'Orchestra', instruments: ['Violin', 'Viola'] };

/** One account with about five months of practice, ending yesterday. The same every time. */
export async function addSampleData(tx, now = Date.now()) {
  const [{ id: userId }] = await tx.query(
    'INSERT INTO users (handle, password_hash, created_at) VALUES ($1, $2, $3) RETURNING id',
    [SAMPLE_LOGIN.handle, await hashPassword(SAMPLE_LOGIN.password), now],
  );

  const [{ id: orchestraId }] = await tx.query(
    'INSERT INTO books (user_id, name, instruments) VALUES ($1, $2, $3) RETURNING id',
    [userId, ORCHESTRA.name, ORCHESTRA.instruments],
  );

  const sessions = [];
  const pauses = [];
  const add = (startedAt, minutes, breakMin, pause) => {
    const type = typeOf(sessions.length);
    const orchestra = type === 'rehearsal' || type === 'performance';
    sessions.push({
      type,
      book_id: orchestra ? orchestraId : null,
      instrument: orchestra ? ORCHESTRA.instruments[sessions.length % 2] : null,
      day: new Date(startedAt).toISOString().slice(0, 10),
      started_at: startedAt,
      ended_at: startedAt + minutes * MIN,
      break_ms: breakMin * MIN,
      notes: NOTES[sessions.length % NOTES.length],
    });
    if (pause) pauses.push({ session: startedAt, started_at: startedAt + 20 * MIN, ended_at: startedAt + (20 + pause) * MIN });
  };

  const midnight = Math.floor(now / DAY) * DAY;
  for (let ago = DAYS; ago >= 1; ago--) {
    const mix = (ago * 7919) % 101; // looks irregular, but never changes
    if (mix < 24 && ago > 6) continue; // a day off; the last six days make a streak
    const minutes = 30 + (mix % 75) + Math.round((DAYS - ago) / 6);
    // Late morning UTC is the same date from the Americas to East Asia.
    add(midnight - ago * DAY + 11 * 60 * MIN + mix * 1000, minutes, mix % 4 === 0 ? 10 : 0, mix % 3 === 0 ? 7 : 0);
    if (mix > 85) add(midnight - ago * DAY + 14 * 60 * MIN, 35, 0, 0);
  }

  // Sent as one list each: a deploy is far from the database, so many small
  // inserts would be slow.
  await tx.query(`
    INSERT INTO sessions (user_id, book_id, instrument, type, day, started_at, ended_at, break_ms, notes)
    SELECT $1, book_id, instrument, type, day, started_at, ended_at, break_ms, notes
    FROM jsonb_to_recordset($2::jsonb)
      AS s(book_id BIGINT, instrument TEXT, type TEXT, day TEXT, started_at BIGINT, ended_at BIGINT, break_ms BIGINT, notes TEXT)
  `, [userId, JSON.stringify(sessions)]);
  await tx.query(`
    INSERT INTO pauses (session_id, started_at, ended_at)
    SELECT sessions.id, p.started_at, p.ended_at
    FROM jsonb_to_recordset($2::jsonb) AS p(session BIGINT, started_at BIGINT, ended_at BIGINT)
    JOIN sessions ON sessions.user_id = $1 AND sessions.started_at = p.session
  `, [userId, JSON.stringify(pauses)]);
}
