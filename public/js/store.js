// The signed-in person's data, and every request that changes it.

export const store = {
  handle: null,
  inviteRequired: false,
  googleClientId: null,
  sessions: [],       // newest first
  books: [],          // the journals, oldest first: { id, name, instruments }. There's always one
  clockOffset: 0,     // server clock minus this device's clock
  draft: null,        // the finish form for a session that just ended: { id, type, breakMin, notes }
  past: null,         // what's typed in the form for a past session: see views/past-form.js
  book: null,         // what's typed in the form for a journal: see views/book-form.js
  importing: null,    // the calendar or CSV file being imported, and what's chosen from it: see views/import.js
};

// Sessions deleted here. A reply that was already on its way mustn't return one.
const removed = new Set();

export const now = () => Date.now() + store.clockOffset;
export const running = () => store.sessions.find((s) => !s.endedAt);
export const finished = () => store.sessions.filter((s) => s.endedAt);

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

const change = async (...args) => put((await request(...args)).session);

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
  if (store.book?.handle !== handle) store.book = null;
  if (store.importing?.handle !== handle) store.importing = null;
  store.handle = handle;
  return true;
}

// Keeps `past`, `book` and `importing`, so nothing is lost when a login runs out. enter()
// drops them if someone else logs in.
export function forget() {
  Object.assign(store, { handle: null, sessions: [], books: [], draft: null });
}

export async function logout() {
  await request('POST', '/logout');
  store.past = null;
  store.book = null;
  store.importing = null;
  forget();
}

export const start = (day, type) => change('POST', '/sessions', { day, type });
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
 * Adds many past sessions, in as few requests as it can. Each adds all it holds or nothing.
 * Resolves to how many weren't in the journal yet. If a later request fails, the error has
 * `added`: how many went in before it. Sending the same sessions again adds only the rest.
 */
export async function importPast(sessions) {
  let added = 0;
  for (const part of parts(sessions)) {
    try {
      const { sessions: saved } = await request('POST', '/sessions/import', { sessions: part });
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

export async function remove(id) {
  await request('DELETE', `/sessions/${id}`);
  removed.add(id);
  store.sessions = store.sessions.filter((s) => s.id !== id);
}

export async function addBook(fields) {
  const { book } = await request('POST', '/books', fields);
  store.books.push(book);
  return book;
}

/** Changes only what's in `fields`. */
export async function updateBook(id, fields) {
  const { book } = await request('PATCH', `/books/${id}`, fields);
  store.books = store.books.map((b) => (b.id === id ? book : b));
  return book;
}

export async function removeBook(id) {
  await request('DELETE', `/books/${id}`);
  store.books = store.books.filter((b) => b.id !== id);
}
