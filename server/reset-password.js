// There is no email on file, so whoever runs the site resets passwords:
//   npm run reset-password -- <handle>
// Uses DATABASE_URL if it is set, or else the data on this computer.
import { randomBytes } from 'node:crypto';
import { hashPassword } from './auth.js';
import { openPostgres } from './db.js';

const handle = process.argv[2];
if (!handle) {
  console.error('Usage: npm run reset-password -- <handle>');
  process.exit(1);
}

const { DATABASE_URL } = process.env;
const db = DATABASE_URL ? openPostgres(DATABASE_URL) : await (await import('./local-db.js')).openLocal('data/postgres');
const password = randomBytes(9).toString('base64url');
const hash = await hashPassword(password);
const user = await db.transaction(async (tx) => {
  const [found] = await tx.query(
    'UPDATE users SET password_hash = $1 WHERE lower(handle) = lower($2) RETURNING id, handle', [hash, handle]);
  if (found) {
    await tx.query('DELETE FROM logins WHERE user_id = $1', [found.id]);
    // Whoever had got in could have made a key, so devices have to be connected again.
    await tx.query('DELETE FROM device_keys WHERE user_id = $1', [found.id]);
  }
  return found;
});
await db.close();

if (user) {
  console.log(`New password for ${user.handle}: ${password}`);
} else {
  console.error(`No one has the handle "${handle}".`);
  process.exitCode = 1;
}
