import { randomBytes } from 'node:crypto';
import { attemptLimiter, tokenHash } from './auth.js';
import { lockPerson, tidy, VISIBLE } from './books.js';
import { HttpError } from './errors.js';

// Keys for a person's own devices and shortcuts, for server/timer.js, the only place that takes
// them. There are two kinds: 'timer' can only control the timer, and 'totals' can also read
// today's and the week's totals and the journals. A key's kind can't be changed, so one that has
// leaked can't quietly be given more.

const KEYS_MAX = 10;
const NAME_MAX = 60;
const KINDS = ['timer', 'totals'];
const KEY = /^pl_[\w-]{43}$/;

/** Oldest first. The keys themselves aren't stored, so they can't be listed. */
export async function listKeys(db, userId) {
  return (await db.query('SELECT * FROM device_keys WHERE user_id = $1 ORDER BY id', [userId])).map(toJson);
}

/** Returns what's stored and, this once, the key itself. Without a kind, it's only for the timer. */
export async function addKey(db, userId, { name, kind = 'timer' }) {
  const checked = checkName(name);
  if (!KINDS.includes(kind)) throw new HttpError(400, 'Choose what the device can use.');
  return db.transaction(async (tx) => {
    // One at a time for each person, so many requests at once can't pass the limit.
    await lockPerson(tx, userId);
    if ((await listKeys(tx, userId)).length >= KEYS_MAX) {
      throw new HttpError(409, `You can connect up to ${KEYS_MAX} devices. Remove one you don’t use first.`);
    }
    const secret = `pl_${randomBytes(32).toString('base64url')}`;
    const [row] = await tx.query(
      'INSERT INTO device_keys (user_id, name, key_hash, created_at, reads_totals) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [userId, checked, tokenHash(secret), Date.now(), kind === 'totals']);
    return { key: toJson(row), secret };
  });
}

export async function renameKey(db, userId, id, { name }) {
  const [row] = await db.query('UPDATE device_keys SET name = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
    [checkName(name), id, userId]);
  if (!row) throw noKey();
  return toJson(row);
}

export async function removeKey(db, userId, id) {
  const gone = await db.query('DELETE FROM device_keys WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
  if (!gone.length) throw noKey();
}

/**
 * Finds whose key a request carries and what kind it is, and notes that it was used. Only wrong
 * keys are counted, so an old one on somebody's phone can't lock out others at the same address.
 */
export function keyChecker(db) {
  const attempts = attemptLimiter(db);
  return async (req) => {
    const [, secret = ''] = /^bearer +(\S+)$/i.exec(req.headers.authorization ?? '') ?? [];
    if (KEY.test(secret)) {
      const [found] = await db.query('UPDATE device_keys SET last_used_at = $1 WHERE key_hash = $2 RETURNING user_id, reads_totals',
        [Date.now(), tokenHash(secret)]);
      if (found) return { userId: found.user_id, kind: kindOf(found) };
      await attempts.count(`key:${req.ip}`, 'Too many tries with a key that doesn’t work. Connect this device again in Practice Log.');
    }
    throw new HttpError(401, 'This device isn’t connected. Connect it again in Practice Log.');
  };
}

// Someone else's key looks the same as one that doesn't exist.
export const noKey = () => new HttpError(404, 'That device is no longer connected.');

function checkName(name) {
  const tidied = typeof name === 'string' ? tidy(name) : '';
  if (!VISIBLE.test(tidied)) throw new HttpError(400, 'Give the device a name.');
  if (tidied.length > NAME_MAX) throw new HttpError(400, `A device’s name can be up to ${NAME_MAX} characters.`);
  return tidied;
}

const kindOf = (row) => (row.reads_totals ? 'totals' : 'timer');

const toJson = (row) => ({
  id: row.id, name: row.name, kind: kindOf(row), createdAt: row.created_at, lastUsedAt: row.last_used_at,
});
