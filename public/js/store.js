// The signed-in person's data, and every request that changes it.

export const store = {
  handle: null,
  inviteRequired: false,
  googleClientId: null,
  sessions: [],       // newest first
  clockOffset: 0,     // server clock minus this device's clock
  draft: null,        // the finish form for a session that just ended: { id, type, breakMin, notes }
  past: null,         // what's typed in the form for a past session: see views/past-form.js
  calendar: null,     // the calendar file being imported, and what's chosen from it: see views/import.js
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
  store.sessions = (await request('GET', '/sessions')).sessions.filter((s) => !removed.has(s.id));
}

/** Logs in or joins. Resolves to false if a new Google user still has to pick a handle. */
export async function enter(kind, fields) {
  const { handle, needsHandle } = await request('POST', `/${kind}`, fields);
  if (needsHandle) return false;
  await loadSessions();
  if (store.past?.handle !== handle) store.past = null;
  if (store.calendar?.handle !== handle) store.calendar = null;
  store.handle = handle;
  return true;
}

// Keeps `past` and `calendar`, so nothing is lost when a login runs out. enter()
// drops them if someone else logs in.
export function forget() {
  Object.assign(store, { handle: null, sessions: [], draft: null });
}

export async function logout() {
  await request('POST', '/logout');
  store.past = null;
  store.calendar = null;
  forget();
}

export const start = (day, type) => change('POST', '/sessions', { day, type });
export const addPast = (fields) => change('POST', '/sessions/past', fields);
/** Adds many past sessions, all or nothing. Resolves to how many weren't in the journal yet. */
export async function importPast(sessions) {
  const added = (await request('POST', '/sessions/import', { sessions })).sessions;
  added.forEach(put);
  // The rest were added from somewhere else, so this list is out of date. They're saved either way.
  if (added.length < sessions.length) await loadSessions().catch(() => {});
  return added.length;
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
