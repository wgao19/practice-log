import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './errors.js';

const scrypt = promisify(scryptCb);

export const COOKIE = 'practice_login';
const LOGIN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function checkHandle(handle) {
  if (typeof handle !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(handle)) {
    throw new HttpError(400, 'Handles are 3 to 20 letters, numbers or underscores.');
  }
  return handle;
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
const tokenHash = (token) => sha256(token).toString('hex');

const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });

export function startLogin(db, req, res, userId) {
  const now = Date.now();
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM logins WHERE expires_at < ?').run(now);
  db.prepare('INSERT INTO logins (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(tokenHash(token), userId, now + LOGIN_TTL_MS);
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: LOGIN_TTL_MS });
}

export function endLogin(db, req, res) {
  const token = readToken(req);
  if (token) db.prepare('DELETE FROM logins WHERE token_hash = ?').run(tokenHash(token));
  res.clearCookie(COOKIE, cookieOptions(req));
}

export function currentUser(db, req) {
  const token = readToken(req);
  if (!token) return undefined;
  return db.prepare(`
    SELECT users.id, users.handle FROM logins JOIN users ON users.id = logins.user_id
    WHERE token_hash = ? AND expires_at > ?
  `).get(tokenHash(token), Date.now());
}

function readToken(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE) return value;
  }
  return undefined;
}

/** Counts failures per key and refuses after `max` within the window. In memory: one process. */
export function failureLimiter({ max = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const failures = new Map();
  return {
    check(key) {
      const entry = failures.get(key);
      if (entry && entry.resetAt > Date.now() && entry.count >= max) {
        throw new HttpError(429, 'Too many attempts. Wait 15 minutes and try again.');
      }
    },
    fail(key) {
      const now = Date.now();
      for (const [k, entry] of failures) if (entry.resetAt <= now) failures.delete(k);
      const entry = failures.get(key) ?? { count: 0, resetAt: now + windowMs };
      entry.count++;
      failures.set(key, entry);
    },
    clear: (key) => failures.delete(key),
  };
}
