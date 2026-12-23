import { after } from 'node:test';
import { createApp } from '../server/app.js';
import { openLocal } from '../server/local-db.js';
import { migrate } from '../server/migrations.js';

// One hook for the file: hooks added from inside a test would run when it ends.
const cleanups = [];
after(async () => { for (const cleanup of cleanups.reverse()) await cleanup(); });

/** An empty, up-to-date database in memory, closed when the test file ends. */
export async function database({ migrated = true } = {}) {
  const db = await openLocal();
  if (migrated) await migrate(db);
  cleanups.push(() => db.close());
  return db;
}

/** Starts an app on a free port and returns its address. */
export async function listen(app) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  cleanups.push(() => { server.closeAllConnections(); server.close(); });
  return `http://localhost:${server.address().port}`;
}

export const serve = async (db, options) => `${await listen(createApp(db, options))}/api`;

/** A browser's worth of cookies: call(method, path, body) → { status, ...json }. */
export function client(url, headers = {}) {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(url + path, {
      method,
      headers: { cookie, ...headers, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, setCookie: set, ...(res.status === 204 ? {} : await res.json()) };
  };
}
