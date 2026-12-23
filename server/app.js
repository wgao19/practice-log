import express from 'express';
import { fileURLToPath } from 'node:url';
import {
  checkHandle, checkPassword, currentUser, endLogin, failureLimiter, hashPassword, safeEqual,
  startLogin, verifyPassword,
} from './auth.js';
import { HttpError } from './errors.js';
import { googleVerifier } from './google-token.js';
import {
  deleteSession, finishSession, listSessions, pauseSession, resumeSession, startSession,
  updateSession,
} from './sessions.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));

export function createApp(db, {
  inviteCode = '', trustProxy = false, googleClientId = '', verifyGoogle = googleVerifier(googleClientId),
} = {}) {
  const app = express();
  const attempts = failureLimiter();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': contentSecurityPolicy(googleClientId),
      'X-Content-Type-Options': 'nosniff',
      // Google's button checks which site it is on, so it needs the origin.
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    next();
  });
  app.use(express.static(PUBLIC_DIR));

  const api = express.Router();
  app.use('/api', api);
  api.use(express.json({ limit: '200kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.body ??= {};
    next();
  });

  api.get('/me', (req, res) => {
    res.json({ handle: currentUser(db, req)?.handle ?? null, inviteRequired: Boolean(inviteCode), googleClientId: googleClientId || null });
  });

  function checkInvite(req) {
    const key = `register:${req.ip}`;
    attempts.check(key);
    if (inviteCode && !safeEqual(String(req.body.invite ?? '').trim(), inviteCode)) {
      attempts.fail(key);
      throw new HttpError(403, 'That invite code isn’t right.');
    }
  }

  // The unique index decides, so two people can't race to the same handle.
  function createUser(handle, { passwordHash = '', googleSub = null }) {
    const { changes, lastInsertRowid } = db
      .prepare(`INSERT INTO users (handle, password_hash, google_sub, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (handle) DO NOTHING`)
      .run(handle, passwordHash, googleSub, Date.now());
    if (!changes) throw new HttpError(409, `The handle “${handle}” is taken. Try another.`);
    return lastInsertRowid;
  }

  api.post('/register', async (req, res) => {
    checkInvite(req);
    const handle = checkHandle(req.body.handle);
    const passwordHash = await hashPassword(checkPassword(req.body.password));
    startLogin(db, req, res, createUser(handle, { passwordHash }));
    res.status(201).json({ handle });
  });

  // Someone new gets { needsHandle: true } back; the page asks for a handle and
  // sends the same token again with it.
  api.post('/google', async (req, res) => {
    if (!googleClientId) throw new HttpError(404, 'Google sign-in isn’t set up here.');
    const { sub } = await verifyGoogle(req.body.credential);
    const user = db.prepare('SELECT id, handle FROM users WHERE google_sub = ?').get(sub);
    if (user) {
      startLogin(db, req, res, user.id);
      return res.json({ handle: user.handle });
    }
    if (req.body.handle === undefined) return res.json({ needsHandle: true });
    checkInvite(req);
    const handle = checkHandle(req.body.handle);
    startLogin(db, req, res, createUser(handle, { googleSub: sub }));
    res.status(201).json({ handle });
  });

  api.post('/login', async (req, res) => {
    const { handle, password } = req.body;
    if (typeof handle !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'Enter your handle and password.');
    }
    const key = `login:${req.ip}:${handle.toLowerCase()}`;
    attempts.check(key);
    const user = db.prepare('SELECT * FROM users WHERE handle = ?').get(handle);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      attempts.fail(key);
      throw new HttpError(401, 'That handle and password don’t match.');
    }
    attempts.clear(key);
    startLogin(db, req, res, user.id);
    res.json({ handle: user.handle });
  });

  api.post('/logout', (req, res) => {
    endLogin(db, req, res);
    res.status(204).end();
  });

  api.use((req, res, next) => {
    req.user = currentUser(db, req);
    if (!req.user) throw new HttpError(401, 'Log in to continue.');
    next();
  });

  // `now` lets the browser correct for a device clock that is off.
  const send = (res, session, status = 200) => res.status(status).json({ session, now: Date.now() });

  api.get('/sessions', (req, res) => {
    res.json({ sessions: listSessions(db, req.user.id), now: Date.now() });
  });
  api.post('/sessions', (req, res) => send(res, startSession(db, req.user.id, req.body.day), 201));
  api.post('/sessions/:id/pause', (req, res) => send(res, pauseSession(db, req.user.id, req.params.id)));
  api.post('/sessions/:id/resume', (req, res) => send(res, resumeSession(db, req.user.id, req.params.id)));
  api.post('/sessions/:id/finish', (req, res) => send(res, finishSession(db, req.user.id, req.params.id)));
  api.patch('/sessions/:id', (req, res) => send(res, updateSession(db, req.user.id, req.params.id, req.body)));
  api.delete('/sessions/:id', (req, res) => {
    deleteSession(db, req.user.id, req.params.id);
    res.status(204).end();
  });

  api.use(() => { throw new HttpError(404, 'Not found.'); });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    const known = err instanceof HttpError;
    res.status(status).json({ error: known ? err.message : 'Something went wrong. Try again.' });
  });

  return app;
}

// The Google entries come from its setup guide, plus the inline styles and data:
// images its button turns out to need. Scripts stay limited to named sources.
function contentSecurityPolicy(withGoogle) {
  const google = 'https://accounts.google.com/gsi/';
  return [
    "default-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
    ...(withGoogle ? [
      `script-src 'self' ${google}client`, `style-src 'self' 'unsafe-inline' ${google}style`, "img-src 'self' data:",
      `connect-src 'self' ${google}`, `frame-src ${google}`,
    ] : []),
  ].join('; ');
}
