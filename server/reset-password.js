// There is no email on file, so whoever runs the server resets passwords:
//   npm run reset-password -- <handle>
import { randomBytes } from 'node:crypto';
import { hashPassword } from './auth.js';
import { openDatabase, transaction } from './db.js';

const handle = process.argv[2];
if (!handle) {
  console.error('Usage: npm run reset-password -- <handle>');
  process.exit(1);
}

const db = openDatabase(process.env.DATABASE_PATH ?? 'data/practice.db');
const user = db.prepare('SELECT id, handle FROM users WHERE handle = ?').get(handle);
if (!user) {
  console.error(`No one has the handle "${handle}".`);
  process.exit(1);
}

const password = randomBytes(9).toString('base64url');
const hash = await hashPassword(password);
transaction(db, () => {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
  db.prepare('DELETE FROM logins WHERE user_id = ?').run(user.id);
});
console.log(`New password for ${user.handle}: ${password}`);
