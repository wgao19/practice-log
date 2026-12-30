import express from 'express';
import { findInstrument, tidyName } from '../public/js/instruments.js';
import { lastUsed } from '../public/js/recording.js';
import { practiceMs } from '../public/js/stats.js';
import { listBooks } from './books.js';
import { HttpError } from './errors.js';
import { keyChecker } from './keys.js';
import {
  finishSession, lastPlayed, moveLastChange, pauseSession, resumeSession, runningSession, startSession,
} from './sessions.js';

// The timer by voice, or from a small device: POST /api/timer. docs/timer.md describes it.
//
// It comes before the login check and has its own: a device key, never a login cookie.
// Keep it to one person's timer. It must not give out notes or past sessions, and no
// other route may take a key.
//
// Every answer, errors too, has a sentence in `say` that makes sense read aloud. The ones
// that aren't errors also have the times behind it, for a device with a screen.

const NAME_MAX = 40; // as long as an instrument's name can be
const TRIES = 3;

export function timerRoutes(db) {
  const router = express.Router();
  const userWithKey = db && keyChecker(db);

  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!db) throw new HttpError(503, 'The database isn’t set up here yet.');
    req.userId = await userWithKey(req);
    next();
  });
  router.post('/', express.json({ limit: '10kb' }), async (req, res) => {
    res.json({ ok: true, ...await control(db, req.userId, req.body ?? {}) });
  });
  // Nothing goes on to the other routes.
  router.use(() => { throw new HttpError(404, 'The timer can’t do that.'); });
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    const known = err instanceof HttpError;
    if (status >= 500 && !known) console.error(err);
    res.status(status).json({ ok: false, say: known ? err.message : 'Something went wrong. Try again.' });
  });
  return router;
}

async function control(db, userId, { action, ...details }) {
  if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) {
    throw new HttpError(400, 'The timer can’t do that. It can start, hold, continue, finish, move the last pause or resume earlier, or say its status.');
  }
  for (let left = TRIES - 1; ; left--) {
    // The journals are read first: if that fails, nothing has been changed yet.
    const [session, books] = await Promise.all([runningSession(db, userId), listBooks(db, userId)]);
    try {
      const { state, say, session: after } = await ACTIONS[action]({ db, userId, session, books, details });
      const now = Date.now();
      return { state, say, now, session: after ? times(after, books, now) : null };
    } catch (err) {
      // The app changed the session at the same moment, so look again and answer from that.
      if (!left || !(err instanceof HttpError) || ![404, 409].includes(err.status)) throw err;
    }
  }
}

/** What a device may know of a session. Name each field, so that notes can't slip in. */
const times = (session, books, now) => ({
  type: session.type,
  journal: books.find((b) => b.id === session.bookId)?.name ?? null,
  instrument: session.instrument,
  startedAt: session.startedAt,
  endedAt: session.endedAt,
  pauses: session.pauses.map(({ startedAt, endedAt }) => ({ startedAt, endedAt })),
  practiceMs: practiceMs(session, now),
});

// Each action answers with the session as it is afterwards.
const idle = { state: 'idle', say: 'Nothing is running.' };
const running = (session, say) => ({ state: 'running', say, session });
const held = (session, say) => ({ state: 'held', say, session });
const saved = (session, say) => ({ state: 'idle', say, session });

const ACTIONS = {
  async start({ db, userId, session, books, details }) {
    if (session) {
      return isHeld(session)
        ? held(session, `You’re on hold, after ${soFar(session)}. To carry on, say back to practice.`)
        : running(session, ALREADY[session.type](soFar(session)));
    }
    const type = word(details.type)?.toLowerCase() ?? 'practice';
    const place = whereToStart(books, await lastPlayed(db, userId), word(details.instrument));
    const started = await startSession(db, userId, { day: details.day, type, ...place });
    const what = type === 'practice' ? 'Started.' : `${NAMES[type]} started.`;
    const name = started.instrument ?? (books.length > 1 ? books.find((b) => b.id === started.bookId)?.name : null);
    return running(started, name ? `${what} ${name}.` : what);
  },

  async hold({ db, userId, session }) {
    if (!session) return idle;
    if (isHeld(session)) return held(session, `Already on hold, after ${soFar(session)}.`);
    const paused = await pauseSession(db, userId, session.id);
    return held(paused, `On hold, after ${soFar(paused)}.`);
  },

  async continue({ db, userId, session }) {
    if (!session) return idle;
    if (!isHeld(session)) return running(session, `You’re not on hold. ${sentenceCase(soFar(session))} so far.`);
    const resumed = await resumeSession(db, userId, session.id);
    const { startedAt, endedAt } = resumed.pauses.at(-1);
    return running(resumed, `Welcome back. That break was ${spoken(endedAt - startedAt)}.`);
  },

  async finish({ db, userId, session }) {
    if (!session) return idle;
    const finished = await finishSession(db, userId, session.id);
    return saved(finished, `Saved. ${sentenceCase(soFar(finished))}.`);
  },

  // For a pause or resume that was pressed late. `from` says which one is meant.
  async move({ db, userId, session, details }) {
    if (!session) return idle;
    const { session: after, moved } = await moveLastChange(db, userId, session.id, details);
    const last = after.pauses.at(-1);
    const at = last && (last.endedAt ?? last.startedAt);
    const what = !last ? 'There’s no pause to move yet.'
      : moved ? `Moved ${spoken(moved)} earlier.`
        : at === details.from ? 'It can’t go any earlier.'
          : at < details.from ? 'It was moved already.'
            : 'Nothing was moved, because you’ve paused or resumed since.';
    return isHeld(after)
      ? held(after, `${what} On hold, after ${soFar(after)}.`)
      : running(after, `${what} ${sentenceCase(soFar(after))} so far.`);
  },

  async status({ session }) {
    if (!session) return idle;
    return isHeld(session)
      ? held(session, `On hold, after ${soFar(session)}.`)
      : running(session, NOW[session.type](soFar(session)));
  },
};

const NAMES = { lesson: 'Lesson', rehearsal: 'Rehearsal', performance: 'Performance' };
const byType = (practice, other) => ({
  practice, ...Object.fromEntries(Object.entries(NAMES).map(([type, name]) => [type, (time) => other(name.toLowerCase(), time)])),
});
const ALREADY = byType((time) => `Already practicing, for ${time}.`,
  (name, time) => `Your ${name} is already running. ${sentenceCase(time)} so far.`);
const NOW = byType((time) => `Practicing, for ${time}.`,
  (name, time) => `Your ${name} is running. ${sentenceCase(time)} so far.`);

/**
 * The journal and instrument to start on: those used last, or the instrument asked for.
 * If that isn't in the journal used last, it's the journal it was played in most recently,
 * or else the oldest that has it.
 */
function whereToStart(books, played, name) {
  // The server doesn't know what was only picked on the Practice page, and never started.
  const last = lastUsed(books, played);
  if (name === undefined) return last;
  const wanted = tidyName(name);
  const having = books.filter((b) => findInstrument(b.instruments, wanted));
  if (!having.length) {
    throw new HttpError(400, `I can’t find ${wanted && wanted.length <= NAME_MAX ? wanted : 'that instrument'} in your journals.`);
  }
  const playedIn = played.find((s) => s.instrument && findInstrument([wanted], s.instrument) && having.some((b) => b.id === s.bookId));
  const book = having.find((b) => b.id === last.bookId) ?? having.find((b) => b.id === playedIn?.bookId) ?? having[0];
  return { bookId: book.id, instrument: findInstrument(book.instruments, wanted) };
}

// A shortcut sends an empty text for what wasn't filled in.
function word(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new HttpError(400, 'The type and the instrument must be words.');
  return value.trim() || undefined;
}

const isHeld = (session) => session.pauses.some((p) => !p.endedAt);
const soFar = (session) => spoken(practiceMs(session, Date.now()));

/** '1 hour 15 minutes', in whole minutes like the app. */
export function spoken(ms) {
  const minutes = Math.floor(ms / 60_000);
  const count = (n, unit) => (n ? [`${n} ${unit}${n === 1 ? '' : 's'}`] : []);
  return [...count(Math.floor(minutes / 60), 'hour'), ...count(minutes % 60, 'minute')].join(' ') || 'less than a minute';
}

const sentenceCase = (text) => text[0].toUpperCase() + text.slice(1);
