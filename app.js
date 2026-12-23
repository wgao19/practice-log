// Vercel's way in. It looks for a file with this name that imports Express and
// exports the app, and it serves public/ itself. Locally, server/index.js is used.
import express from 'express';
import { createApp } from './server/app.js';
import { appOptions } from './server/config.js';
import { openPostgres } from './server/db.js';

const { DATABASE_URL } = process.env;

const app = express();
app.disable('x-powered-by');
app.use(createApp(DATABASE_URL ? openPostgres(DATABASE_URL) : null, appOptions()));

export default app;
