// Vercel's build command: gets the database ready for the version being deployed.
// A failure here stops the deploy, so the old version stays live.
import { pathToFileURL } from 'node:url';
import { openPostgres } from './db.js';
import { migrate } from './migrations.js';
import { isTestDatabase, resetTestDatabase } from './test-database.js';

export async function prepareDatabase(environment, db) {
  if (environment === 'production') {
    if (!db) throw new Error('DATABASE_URL isn’t set for Production. Connect the live database, then redeploy.');
    if (await isTestDatabase(db)) {
      throw new Error('Production’s DATABASE_URL points to a test database, which previews wipe. Connect the live one.');
    }
    return `Applied ${await migrate(db)} migration(s) to the live database.`;
  }
  if (environment === 'preview') {
    if (!db) return 'DATABASE_URL isn’t set for Preview, so this preview can’t log anyone in.';
    await resetTestDatabase(db);
    return 'Reset the test database and added the sample account.';
  }
  return 'Not a Vercel deploy, so the database is left alone.';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { VERCEL_ENV, DATABASE_URL } = process.env;
  const db = DATABASE_URL ? openPostgres(DATABASE_URL) : null;
  try {
    console.log(await prepareDatabase(VERCEL_ENV, db));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await db?.close();
  }
}
