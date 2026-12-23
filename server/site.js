import express from 'express';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

/** The whole site for local use: does what Vercel does in front of the app. */
export function localSite(app) {
  // The same headers as the live site, from the same file.
  const { headers: [{ headers }] } = JSON.parse(readFileSync(path('../vercel.json'), 'utf8'));
  const site = express();
  site.disable('x-powered-by');
  site.use((req, res, next) => {
    for (const { key, value } of headers) res.set(key, value);
    next();
  });
  site.use(express.static(path('../public')));
  site.use(app);
  return site;
}
