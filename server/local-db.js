// Kept apart from db.js so that Vercel doesn't bundle PGlite with the live app.
import { PGlite } from '@electric-sql/pglite';
import { BIGINT } from './db.js';

/**
 * Postgres inside this process, for local development and tests. `path` is a
 * folder to keep the data in; without one it lives in memory.
 */
export async function openLocal(path) {
  const lite = await PGlite.create({ dataDir: path, parsers: { [BIGINT]: Number } });
  const on = (target) => ({
    query: async (text, params) => (await target.query(text, params)).rows,
    exec: async (text) => { await target.exec(text); },
  });
  return { ...on(lite), transaction: (fn) => lite.transaction((tx) => fn(on(tx))), close: () => lite.close() };
}
