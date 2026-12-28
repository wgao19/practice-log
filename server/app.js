import express from 'express';
import {
  attemptLimiter, checkHandle, checkPassword, currentUser, endLogin, findByHandle, hashPassword,
  safeEqual, startLogin, verifyPassword,
} from './auth.js';
import { addBook, deleteBook, listBooks, noBook, updateBook } from './books.js';
import { HttpError } from './errors.js';
import { googleVerifier } from './google-token.js';
import { addKey, listKeys, noKey, removeKey, renameKey } from './keys.js';
import {
  addPastSession, deleteSession, finishSession, importSessions, listSessions, moveSessions, pauseSession, resumeSession,
  startSession, updateSession,
} from './sessions.js';
import { timerRoutes } from './timer.js';

/** The API. `db` is null on a deploy that has no database connected. */
export function createApp(db, {
  inviteCode = '', trustProxy = false, googleClientId = '', verifyGoogle = googleVerifier(googleClientId),
} = {}) {
  const app = express();
  const attempts = attemptLimiter(db);
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  // Has its own check, for a device key instead of a login. No key gets past it to the routes below.
  app.use('/api/timer', timerRoutes(db));

  const api = express.Router();
  app.use('/api', api);
  // An import is larger, and is only read once the person is known to be logged in.
  const json = express.json({ limit: '200kb' });
  api.use((req, res, next) => (req.path === '/sessions/import' ? next() : json(req, res, next)));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.body ??= {};
    if (!db) throw new HttpError(503, 'The database isn’t set up here yet.');
    next();
  });

  api.get('/me', async (req, res) => {
    const user = await currentUser(db, req);
    res.json({ handle: user?.handle ?? null, inviteRequired: Boolean(inviteCode), googleClientId: googleClientId || null });
  });

  async function checkInvite(req) {
    if (!inviteCode) return;
    const key = `invite:${req.ip}`;
    await attempts.count(key);
    if (!safeEqual(String(req.body.invite ?? '').trim(), inviteCode)) {
      throw new HttpError(403, 'That invite code isn’t right.');
    }
    await attempts.clear(key);
  }

  // The unique index decides, so two people can't race to the same handle.
  async function createUser(handle, { passwordHash = null, googleSub = null }) {
    const [user] = await db.query(`
      INSERT INTO users (handle, password_hash, google_sub, created_at) VALUES ($1, $2, $3, $4)
      ON CONFLICT (lower(handle)) DO NOTHING RETURNING id
    `, [handle, passwordHash, googleSub, Date.now()]);
    if (!user) throw new HttpError(409, `The handle “${handle}” is taken. Try another.`);
    return user.id;
  }

  api.post('/register', async (req, res) => {
    await checkInvite(req);
    const handle = checkHandle(req.body.handle);
    const passwordHash = await hashPassword(checkPassword(req.body.password));
    await startLogin(db, req, res, await createUser(handle, { passwordHash }));
    res.status(201).json({ handle });
  });

  // Someone new gets { needsHandle: true } back; the page asks for a handle and
  // sends the same token again with it.
  api.post('/google', async (req, res) => {
    if (!googleClientId) throw new HttpError(404, 'Google sign-in isn’t set up here.');
    const { sub } = await verifyGoogle(req.body.credential);
    const [user] = await db.query('SELECT id, handle FROM users WHERE google_sub = $1', [sub]);
    if (user) {
      await startLogin(db, req, res, user.id);
      return res.json({ handle: user.handle });
    }
    if (req.body.handle === undefined) return res.json({ needsHandle: true });
    await checkInvite(req);
    const handle = checkHandle(req.body.handle);
    await startLogin(db, req, res, await createUser(handle, { googleSub: sub }));
    res.status(201).json({ handle });
  });

  api.post('/login', async (req, res) => {
    const { handle, password } = req.body;
    if (typeof handle !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'Enter your handle and password.');
    }
    const key = `login:${req.ip}:${handle.toLowerCase()}`;
    await attempts.count(key);
    const user = await findByHandle(db, handle);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw new HttpError(401, 'That handle and password don’t match.');
    }
    await attempts.clear(key);
    await startLogin(db, req, res, user.id);
    res.json({ handle: user.handle });
  });

  api.post('/logout', async (req, res) => {
    await endLogin(db, req, res);
    res.status(204).end();
  });

  api.use(async (req, res, next) => {
    req.user = await currentUser(db, req);
    if (!req.user) throw new HttpError(401, 'Log in to continue.');
    next();
  });

  api.param('id', (req, res, next, id) => {
    if (!/^\d{1,15}$/.test(id)) throw new HttpError(404, 'That session no longer exists.');
    next();
  });

  api.param('bookId', (req, res, next, id) => {
    if (!/^\d{1,15}$/.test(id)) throw noBook();
    next();
  });

  api.param('keyId', (req, res, next, id) => {
    if (!/^\d{1,15}$/.test(id)) throw noKey();
    next();
  });

  // `now` lets the browser correct for a device clock that is off.
  const send = (res, session, status = 200) => res.status(status).json({ session, now: Date.now() });

  api.get('/sessions', async (req, res) => {
    const [sessions, books] = await Promise.all([listSessions(db, req.user.id), listBooks(db, req.user.id)]);
    res.json({ sessions, books, now: Date.now() });
  });
  api.post('/sessions', async (req, res) => send(res, await startSession(db, req.user.id, req.body), 201));
  api.post('/sessions/past', async (req, res) => send(res, await addPastSession(db, req.user.id, req.body), 201));
  api.post('/sessions/import', express.json({ limit: '2mb' }), async (req, res) => {
    res.status(201).json({ sessions: await importSessions(db, req.user.id, req.body ?? {}), now: Date.now() });
  });
  api.post('/sessions/move', async (req, res) => {
    await moveSessions(db, req.user.id, req.body);
    res.status(204).end();
  });
  api.post('/sessions/:id/pause', async (req, res) => send(res, await pauseSession(db, req.user.id, req.params.id)));
  api.post('/sessions/:id/resume', async (req, res) => send(res, await resumeSession(db, req.user.id, req.params.id)));
  api.post('/sessions/:id/finish', async (req, res) => send(res, await finishSession(db, req.user.id, req.params.id)));
  api.patch('/sessions/:id', async (req, res) => send(res, await updateSession(db, req.user.id, req.params.id, req.body)));
  api.delete('/sessions/:id', async (req, res) => {
    await deleteSession(db, req.user.id, req.params.id);
    res.status(204).end();
  });

  // GET /sessions has the list of books.
  api.post('/books', async (req, res) => {
    res.status(201).json({ book: await addBook(db, req.user.id, req.body) });
  });
  api.patch('/books/:bookId', async (req, res) => {
    res.json({ book: await updateBook(db, req.user.id, req.params.bookId, req.body) });
  });
  api.delete('/books/:bookId', async (req, res) => {
    await deleteBook(db, req.user.id, req.params.bookId);
    res.status(204).end();
  });

  api.get('/keys', async (req, res) => res.json({ keys: await listKeys(db, req.user.id) }));
  // The only answer that ever has the key itself, as `secret`.
  api.post('/keys', async (req, res) => { res.status(201).json(await addKey(db, req.user.id, req.body)); });
  api.patch('/keys/:keyId', async (req, res) => {
    res.json({ key: await renameKey(db, req.user.id, req.params.keyId, req.body) });
  });
  api.delete('/keys/:keyId', async (req, res) => {
    await removeKey(db, req.user.id, req.params.keyId);
    res.status(204).end();
  });

  api.use(() => { throw new HttpError(404, 'Not found.'); });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    const known = err instanceof HttpError;
    if (status >= 500 && !known) console.error(err);
    res.status(status).json({ error: known ? err.message : 'Something went wrong. Try again.' });
  });

  return app;
}
