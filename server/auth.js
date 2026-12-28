import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './errors.js';

const scrypt = promisify(scryptCb);

export const COOKIE = 'practice_login';
const LOGIN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const isHandle = (handle) => typeof handle === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(handle);

export function checkHandle(handle) {
  if (!isHandle(handle)) throw new HttpError(400, 'Handles are 3 to 20 letters, numbers or underscores.');
  return handle;
}

export async function findByHandle(db, handle) {
  if (!isHandle(handle)) return undefined;
  const [user] = await db.query('SELECT * FROM users WHERE lower(handle) = lower($1)', [handle]);
  return user;
}

export function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
    throw new HttpError(400, 'Use a password of at least 8 characters.');
  }
  return password;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (!stored) return false; // joined with Google
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await scrypt(password, salt, 32), key);
}

export const safeEqual = (a, b) => timingSafeEqual(sha256(a), sha256(b));

const sha256 = (value) => createHash('sha256').update(value).digest();
// Only the hash is stored, so a leaked database can't be used to log in.
export const tokenHash = (token) => sha256(token).toString('hex');

const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

export async function startLogin(db, req, res, userId) {
  const now = Date.now();
  const token = randomBytes(32).toString('base64url');
  await db.query('DELETE FROM logins WHERE expires_at < $1', [now]);
  await db.query('INSERT INTO logins (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [tokenHash(token), userId, now + LOGIN_TTL_MS]);
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: LOGIN_TTL_MS });
}

export async function endLogin(db, req, res) {
  const token = readToken(req);
  if (token) await db.query('DELETE FROM logins WHERE token_hash = $1', [tokenHash(token)]);
  res.clearCookie(COOKIE, cookieOptions(req));
}

export async function currentUser(db, req) {
  const token = readToken(req);
  if (!token) return undefined;
  const [user] = await db.query(`
    SELECT users.id, users.handle FROM logins JOIN users ON users.id = logins.user_id
    WHERE token_hash = $1 AND expires_at > $2
  `, [tokenHash(token), Date.now()]);
  return user;
}

function readToken(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE) return value;
  }
  return undefined;
}

/**
 * Limits guesses at a password or invite code. Each try is counted before it is
 * checked, so many at once can't slip through; a correct one clears the count.
 * Kept in the database because the live site runs as several processes.
 */
export function attemptLimiter(db, { max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const hash = (key) => sha256(key).toString('hex');
  return {
    async count(key, message = 'Too many attempts. Wait 15 minutes and try again.') {
      const now = Date.now();
      await db.query('DELETE FROM attempts WHERE reset_at <= $1', [now]);
      const [{ count }] = await db.query(`
        INSERT INTO attempts (key_hash, count, reset_at) VALUES ($1, 1, $2)
        ON CONFLICT (key_hash) DO UPDATE SET count = attempts.count + 1 RETURNING count
      `, [hash(key), now + windowMs]);
      if (count > max) throw new HttpError(429, message);
    },
    clear: (key) => db.query('DELETE FROM attempts WHERE key_hash = $1', [hash(key)]),
  };
}
