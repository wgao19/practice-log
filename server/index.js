import { createApp } from './app.js';
import { openDatabase } from './db.js';

const { PORT = 3000, DATABASE_PATH = 'data/practice.db', INVITE_CODE = '', TRUST_PROXY, GOOGLE_CLIENT_ID = '' } = process.env;

const db = openDatabase(DATABASE_PATH);
const app = createApp(db, {
  inviteCode: INVITE_CODE.trim(),
  trustProxy: TRUST_PROXY === '1',
  googleClientId: GOOGLE_CLIENT_ID.trim(),
});

const server = app.listen(Number(PORT), (err) => {
  if (err) throw err;
  console.log(`Practice Log is running at http://localhost:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
