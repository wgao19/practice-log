// Checks the ID token that the "Sign in with Google" button hands the page.
// Ported from szuk-and-wei's api/_lib/google-token.js. Rules:
// developers.google.com/identity/gsi/web/guides/verify-google-id-token
import { createPublicKey, verify } from 'node:crypto';
import { HttpError } from './errors.js';

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const SKEW_SECONDS = 60;
const DEFAULT_MAX_AGE = 3600;

const refuse = () => new HttpError(401, 'Google sign-in didn’t work. Try again.');

/** Returns a function that takes a token and resolves to its verified claims. */
export function googleVerifier(clientId, fetchImpl = fetch) {
  let keys = new Map();
  let expiresAt = 0;

  async function loadKeys() {
    try {
      const res = await fetchImpl(CERTS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      keys = new Map(body.keys
        .filter((jwk) => jwk.kty === 'RSA' && jwk.kid)
        .map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: 'jwk' })]));
      const maxAge = /max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? DEFAULT_MAX_AGE;
      expiresAt = Date.now() + Number(maxAge) * 1000;
    } catch (err) {
      console.error('Loading Google’s keys failed:', err);
      throw new HttpError(502, 'Can’t reach Google to check your sign-in. Try again.');
    }
  }

  return async function verifyToken(token) {
    if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw refuse();
    const [head, body, signature] = token.split('.');
    let header, claims;
    try {
      [header, claims] = [head, body].map((part) => JSON.parse(Buffer.from(part, 'base64url')));
    } catch {
      throw refuse();
    }
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string') throw refuse();

    // An unknown key may just mean Google has rotated them since the last load.
    if (Date.now() >= expiresAt || !keys.has(header.kid)) await loadKeys();
    const key = keys.get(header.kid);
    if (!key || !verify('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'))) {
      throw refuse();
    }

    const now = Date.now() / 1000;
    if (claims?.aud !== clientId || !ISSUERS.has(claims.iss)
      || typeof claims.exp !== 'number' || claims.exp + SKEW_SECONDS < now
      || typeof claims.sub !== 'string' || !claims.sub) throw refuse();
    return claims;
  };
}
