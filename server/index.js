// Runs the app on this computer. Data is kept in data/, or in memory with
// --sample, which starts from the sample account that previews use.
import { mkdirSync } from 'node:fs';
import { createApp } from './app.js';
import { appOptions } from './config.js';
import { openLocal } from './local-db.js';
import { migrate } from './migrations.js';
import { SAMPLE_LOGIN } from './sample-data.js';
import { localSite } from './site.js';
import { resetTestDatabase } from './test-database.js';

const PORT = Number(process.env.PORT ?? 3000);
const sample = process.argv.includes('--sample');

if (!sample) mkdirSync('data', { recursive: true });
const db = await openLocal(sample ? undefined : 'data/postgres');
await (sample ? resetTestDatabase(db) : migrate(db));

const server = localSite(createApp(db, appOptions())).listen(PORT, (err) => {
  if (err) throw err;
  console.log(`Practice Log is running at http://localhost:${PORT}`);
  if (sample) console.log(`Log in as ${SAMPLE_LOGIN.handle} with the password ${SAMPLE_LOGIN.password}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => { await db.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
