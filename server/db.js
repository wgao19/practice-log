import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

// Every database here offers the same three things:
//   query(text, params) → rows
//   exec(text)          → runs several statements at once
//   transaction(fn)     → fn gets { query, exec } that commit or roll back together
// plus close().

// Ids and times are BIGINT, which Postgres drivers may hand back as text.
export const BIGINT = 20;
pg.types.setTypeParser(BIGINT, Number);

const CONNECT_ATTEMPTS = 3;

/** Neon, or any other Postgres server. */
export function openPostgres(url, { Pool = pg.Pool, retryMs = 700 } = {}) {
  const pool = new Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 10_000 });
  // Neon closes idle connections when it goes to sleep. Without a listener
  // that would crash the process.
  pool.on('error', (err) => console.warn('Idle database connection closed:', err.message));
  attachDatabasePool(pool);

  // The first connection can fail while Neon wakes up. Nothing has been sent
  // yet at that point, so trying again is safe.
  async function connect(attempt = 1) {
    try {
      return await pool.connect();
    } catch (err) {
      if (attempt >= CONNECT_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, retryMs * attempt));
      return connect(attempt + 1);
    }
  }

  async function withClient(fn) {
    const client = await connect();
    let failure;
    try {
      return await fn(client);
    } catch (err) {
      failure = err;
      throw err;
    } finally {
      // An SQL error leaves the connection usable; anything else might not.
      client.release(failure && !(failure instanceof pg.DatabaseError) && !failure.status ? failure : undefined);
    }
  }

  const on = (client) => ({
    query: async (text, params) => (await client.query(text, params)).rows,
    exec: async (text) => { await client.query(text); },
  });

  return {
    query: (text, params) => withClient((client) => on(client).query(text, params)),
    exec: (text) => withClient((client) => on(client).exec(text)),
    transaction: (fn) => withClient(async (client) => {
      await client.query('BEGIN');
      try {
        const result = await fn(on(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        // If the connection itself broke, the server has rolled back already.
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    }),
    close: () => pool.end(),
  };
}
