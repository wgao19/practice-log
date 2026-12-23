import { applyMigrations, lock } from './migrations.js';
import { addSampleData } from './sample-data.js';

// A table with this name marks a database as one that may be wiped.
const MARKER = 'this_is_a_test_database';

const tables = async (tx) =>
  (await tx.query("SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public'")).map((t) => t.name);

export const isTestDatabase = async (db) => (await tables(db)).includes(MARKER);

/**
 * Empties the database and fills it with sample data. Refuses unless it is
 * brand new or was marked by an earlier reset, so that pointing this at the
 * live database by mistake deletes nothing.
 */
export async function resetTestDatabase(db) {
  await db.transaction(async (tx) => {
    await lock(tx);
    const existing = await tables(tx);
    if (existing.length && !existing.includes(MARKER)) {
      throw new Error('Refusing to reset: this database has tables and isn’t marked as a test database. '
        + 'Check that Preview’s DATABASE_URL points to the test database, not the live one.');
    }
    if (existing.length) await tx.exec(`DROP TABLE ${existing.join(', ')} CASCADE`);
    await tx.exec(`CREATE TABLE ${MARKER} ()`);
    await applyMigrations(tx);
    await addSampleData(tx);
  });
}
