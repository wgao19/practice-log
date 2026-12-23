// Each entry runs once, in order. Append to change the schema; never edit an
// entry that has already shipped. Migrations run just before a new version
// goes live, so each must also work with the version it replaces.
export const MIGRATIONS = [
  `
  CREATE TABLE users (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    handle        TEXT NOT NULL,
    password_hash TEXT,         -- null for people who joined with Google
    google_sub    TEXT UNIQUE,  -- Google's permanent id for the person
    created_at    BIGINT NOT NULL
  );
  CREATE UNIQUE INDEX users_by_handle ON users (lower(handle));

  CREATE TABLE logins (
    token_hash TEXT PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  );
  CREATE INDEX logins_by_user ON logins(user_id);

  CREATE TABLE attempts (
    key_hash TEXT PRIMARY KEY,
    count    INTEGER NOT NULL,
    reset_at BIGINT NOT NULL
  );

  -- Times are epoch milliseconds. day is the calendar date where the player
  -- was when they started, so stats don't shift when they travel.
  CREATE TABLE sessions (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    started_at BIGINT NOT NULL,
    ended_at   BIGINT,
    break_ms   BIGINT NOT NULL DEFAULT 0,
    notes      TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX sessions_by_user ON sessions(user_id, started_at);
  CREATE UNIQUE INDEX one_running_session ON sessions(user_id) WHERE ended_at IS NULL;

  CREATE TABLE pauses (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    started_at BIGINT NOT NULL,
    ended_at   BIGINT
  );
  CREATE INDEX pauses_by_session ON pauses(session_id);
  CREATE UNIQUE INDEX one_open_pause ON pauses(session_id) WHERE ended_at IS NULL;
  `,
  // The default covers existing sessions, and the version that doesn't send a type.
  "ALTER TABLE sessions ADD COLUMN type TEXT NOT NULL DEFAULT 'practice'",
];

// Held for the whole transaction, so two deploys can't migrate at once.
export const lock = (tx) => tx.query('SELECT pg_advisory_xact_lock(7302215)');

/** Brings the schema up to date, all or nothing. Returns how many entries ran. */
export async function migrate(db, migrations = MIGRATIONS) {
  return db.transaction(async (tx) => {
    await lock(tx);
    return applyMigrations(tx, migrations);
  });
}

export async function applyMigrations(tx, migrations = MIGRATIONS) {
  await tx.exec('CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY)');
  const [{ done }] = await tx.query('SELECT count(*)::int AS done FROM migrations');
  for (let i = done; i < migrations.length; i++) {
    await tx.exec(migrations[i]);
    await tx.query('INSERT INTO migrations (id) VALUES ($1)', [i + 1]);
  }
  return Math.max(0, migrations.length - done);
}
