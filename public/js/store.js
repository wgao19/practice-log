// The signed-in person's data, and every request that changes it.

import { lastUsed, startIn } from './recording.js';

export const store = {
  handle: null,
  inviteRequired: false,
  googleClientId: null,
  sessions: [],       // newest first
  books: [],          // the journals, oldest first: { id, name, instruments, createdAt }. There's always one
  clockOffset: 0,     // server clock minus this device's clock
  picked: null,       // the journal and instrument last chosen, and when: { bookId, instrument, at }. See pick()
  reading: null,      // the id of the journal on show in History, or null for all: see readBook()
  counting: null,     // the journal or instrument on show in Stats, or null for everything: { handle, key }
  startOn: null,      // the journal and instrument the next page starts on: see takeStart()
  draft: null,        // the finish form for a session that just ended: { id, type, breakMin, notes, into }
  past: null,         // what's typed in the form for a past session: see views/past-form.js
  bookForms: new Map(), // what's typed in each journal's form, by its id: see views/book-form.js
  moving: null,       // the sessions being chosen for a journal: see views/existing.js
  movedHere: 0,       // how many just moved to the journal about to open: see views/journal.js
  importing: null,    // the calendar or CSV file being imported, and what's chosen from it: see views/import.js
};

// Sessions deleted here. A reply that was already on its way mustn't return one.
const removed = new Set();

export const now = () => Date.now() + store.clockOffset;
export const running = () => store.sessions.find((s) => !s.endedAt);
export const finished = () => store.sessions.filter((s) => s.endedAt);

/** The one journal being read, if there's more than one and it still exists. */
export const readingBook = () => (store.books.length > 1 ? store.books.find((b) => b.id === store.reading) : undefined);

/** What a new session starts on, on every page. */
export const current = () => lastUsed(store.books, store.sessions, store.picked);

/** Remembers a choice of journal and instrument for every page. History follows if it shows only one. */
export function pick({ bookId, instrument }) {
  store.picked = { bookId, instrument, at: now() };
  if (readingBook()) store.reading = bookId;
}

/** Shows one journal in History, or all with null. Recording moves to the one shown. */
export function readBook(id) {
  store.reading = id;
  const book = readingBook();
  if (book) pick(current().bookId === id ? current() : startIn(book, store.sessions));
}

/** What an empty journal's link asked for, once: later visits start as usual. */
export function takeStart() {
  const into = store.startOn;
  store.startOn = null;
  return into ?? undefined;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(method, path, body, options) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      ...options,
    });
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again.');
  if (data.now) store.clockOffset = data.now - Date.now();
  return data;
}

function put(session) {
  if (removed.has(session.id)) return session;
  const i = store.sessions.findIndex((s) => s.id === session.id);
  if (i === -1) store.sessions.push(session);
  else store.sessions[i] = session;
  store.sessions.sort((a, b) => b.startedAt - a.startedAt);
  return session;
}

// How many times a session's journal was changed from the timer. See record().
let recorded = 0;

async function change(...args) {
  const before = recorded;
  let { session } = await request(...args);
  if (recorded !== before) {
    // Sent before the journal was changed, so this reply may still have the old one.
    const { bookId, instrument } = store.sessions.find((s) => s.id === session.id) ?? session;
    session = { ...session, bookId, instrument };
  }
  put(session);
  // Moved on another device to a journal this one hasn't heard of. The change itself is saved.
  if (session.bookId && !store.books.some((b) => b.id === session.bookId)) await loadSessions().catch(() => {});
  return session;
}

export async function loadMe() {
  const { handle, inviteRequired, googleClientId } = await request('GET', '/me');
  store.googleClientId = googleClientId;
  store.inviteRequired = inviteRequired;
  store.handle = handle;
  if (handle) await loadSessions();
}

export async function loadSessions() {
  const { sessions, books } = await request('GET', '/sessions');
  store.sessions = sessions.filter((s) => !removed.has(s.id));
  store.books = books;
}

/** Logs in or joins. Resolves to false if a new Google user still has to pick a handle. */
export async function enter(kind, fields) {
  const { handle, needsHandle } = await request('POST', `/${kind}`, fields);
  if (needsHandle) return false;
  await loadSessions();
  if (store.past?.handle !== handle) store.past = null;
  if ([...store.bookForms.values()].some((draft) => draft.handle !== handle)) store.bookForms.clear();
  if (store.importing?.handle !== handle) store.importing = null;
  if (store.moving?.handle !== handle) store.moving = null;
  if (store.counting?.handle !== handle) store.counting = null;
  store.handle = handle;
  return true;
}

// Keeps `past`, `bookForms`, `importing`, `moving` and `counting`, so nothing is lost when a login runs out.
// enter() drops them if someone else logs in.
export function forget() {
  Object.assign(store, { handle: null, sessions: [], books: [], draft: null });
}

export async function logout() {
  await request('POST', '/logout');
  store.past = null;
  store.bookForms.clear();
  store.importing = null;
  store.moving = null;
  store.picked = null;
  store.reading = null;
  store.counting = null;
  forget();
}

/** `into` is the journal and instrument: { bookId, instrument }. */
export const start = (day, type, into) => change('POST', '/sessions', { day, type, ...into });
export const addPast = (fields) => change('POST', '/sessions/past', fields);

// What the server takes at once: see IMPORT_MAX in server/sessions.js and the limit in server/app.js.
const PART_MAX = 500;
const PART_BYTES = 1_900_000;

/** Splits sessions into lists that are each small enough for one request. */
export function parts(sessions) {
  const lists = [];
  let bytes = Infinity;
  for (const session of sessions) {
    const size = new TextEncoder().encode(JSON.stringify(session)).length + 1;
    if (bytes + size > PART_BYTES || lists.at(-1).length === PART_MAX) {
      lists.push([]);
      bytes = 0;
    }
    lists.at(-1).push(session);
    bytes += size;
  }
  return lists;
}

/**
 * Adds many past sessions, all to the journal and instrument `into`, in as few requests as it
 * can. Each adds all it holds or nothing.
 * Resolves to how many weren't in any journal yet. If a later request fails, the error has
 * `added`: how many went in before it. Sending the same sessions again adds only the rest.
 */
export async function importPast(sessions, into) {
  let added = 0;
  for (const part of parts(sessions)) {
    try {
      const { sessions: saved } = await request('POST', '/sessions/import', { ...into, sessions: part });
      saved.forEach(put);
      added += saved.length;
    } catch (err) {
      if (added) {
        err.added = added;
        err.message = `Added ${added.toLocaleString()} of ${sessions.length.toLocaleString()} sessions. ${err.message}`;
      }
      throw err;
    }
  }
  // The rest were added from somewhere else, so this list is out of date. They're saved either way.
  if (added < sessions.length) await loadSessions().catch(() => {});
  return added;
}
export const pause = (id) => change('POST', `/sessions/${id}/pause`);
export const resume = (id) => change('POST', `/sessions/${id}/resume`);
export const finish = (id) => change('POST', `/sessions/${id}/finish`);
// keepalive lets notes finish saving while the page is closing.
export const save = (id, fields) =>
  change('PATCH', `/sessions/${id}`, fields, { keepalive: JSON.stringify(fields).length < 20_000 });

/**
 * Changes the journal and instrument of the session being timed. Only those are taken from the
 * reply, because the session may have been paused, or its notes saved, while it was on its way.
 */
export async function record(id, into) {
  const { bookId, instrument } = (await request('PATCH', `/sessions/${id}`, into)).session;
  recorded++;
  store.sessions = store.sessions.map((s) => (s.id === id ? { ...s, bookId, instrument } : s));
}

export async function remove(id) {
  await request('DELETE', `/sessions/${id}`);
  removed.add(id);
  store.sessions = store.sessions.filter((s) => s.id !== id);
}

/** Moves sessions to a journal, all or none. They keep the instrument they have if none is given. */
export async function moveTo(bookId, ids, instrument) {
  await request('POST', '/sessions/move', { ids, bookId, instrument });
  const moved = new Set(ids);
  store.sessions = store.sessions.map((s) => (moved.has(s.id) ? { ...s, bookId, instrument: instrument ?? s.instrument } : s));
}

export async function addBook(fields) {
  const { book } = await request('POST', '/books', fields);
  store.books.push(book);
  return book;
}

/** Changes only what's in `fields`. With `markOlder`, sessions without an instrument get the only one. */
export async function updateBook(id, fields) {
  const { book } = await request('PATCH', `/books/${id}`, fields);
  store.books = store.books.map((b) => (b.id === id ? book : b));
  if (fields.markOlder) {
    store.sessions = store.sessions.map((s) => (s.bookId === id && s.instrument === null ? { ...s, instrument: book.instruments[0] } : s));
  }
  return book;
}

export async function removeBook(id) {
  await request('DELETE', `/books/${id}`);
  store.books = store.books.filter((b) => b.id !== id);
}

// The devices that can control the timer. They aren't kept here, and a new one's key must not be.
export const listDevices = async () => (await request('GET', '/keys')).keys;
/** Resolves to the device as `key`, and the key itself as `secret`, which can't be had again. */
export const addDevice = (name, kind) => request('POST', '/keys', { name, kind });
export const renameDevice = async (id, name) => (await request('PATCH', `/keys/${id}`, { name })).key;
export const removeDevice = (id) => request('DELETE', `/keys/${id}`);
