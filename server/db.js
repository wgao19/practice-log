import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Each entry runs once, in order. Append to change the schema; never edit an
// entry that has already shipped.
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id            INTEGER PRIMARY KEY,
    handle        TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  );

  CREATE TABLE logins (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  -- Times are epoch milliseconds. \`day\` is the calendar date where the player
  -- was when they started, so stats don't shift when they travel.
  CREATE TABLE sessions (
    id         INTEGER PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at   INTEGER,
    break_ms   INTEGER NOT NULL DEFAULT 0,
    notes      TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX sessions_by_user ON sessions(user_id, started_at);
  CREATE UNIQUE INDEX one_running_session ON sessions(user_id) WHERE ended_at IS NULL;

  CREATE TABLE pauses (
    id         INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    started_at INTEGER NOT NULL,
    ended_at   INTEGER
  );
  CREATE UNIQUE INDEX one_open_pause ON pauses(session_id) WHERE ended_at IS NULL;
  CREATE INDEX pauses_by_session ON pauses(session_id);
  `,
  // Google's permanent id for the person. People who joined with Google have
  // an empty password_hash, which no password matches.
  `
  ALTER TABLE users ADD COLUMN google_sub TEXT;
  CREATE UNIQUE INDEX users_by_google_sub ON users(google_sub);
  `,
];

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  for (let i = version; i < MIGRATIONS.length; i++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
