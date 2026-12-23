// Vercel's way in. It looks for a file with this name that imports Express and
// exports the app, and it serves the files in public/ itself, except the home page. Locally, server/index.js is used.
import express from 'express';
import { readFileSync } from 'node:fs';
import { createApp } from './server/app.js';
import { appOptions } from './server/config.js';
import { openPostgres } from './server/db.js';

const { DATABASE_URL } = process.env;

const app = express();
app.disable('x-powered-by');

// Vercel sends / here even though public/index.html exists, and before it looks
// at any rewrite in vercel.json.
const home = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
app.get('/', (req, res) => {
  res.set('Cache-Control', 'public, max-age=0, must-revalidate').type('html').send(home);
});

app.use(createApp(DATABASE_URL ? openPostgres(DATABASE_URL) : null, appOptions()));

export default app;
