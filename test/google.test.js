import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { after, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { googleVerifier } from '../server/google-token.js';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';

function fakeGoogle() {
  let key;
  let kid = 0;
  const google = {
    loads: 0,
    rotate() { key = generateKeyPairSync('rsa', { modulusLength: 2048 }); kid++; },
    async fetch() {
      google.loads++;
      return Response.json({ keys: [{ ...key.publicKey.export({ format: 'jwk' }), kid: String(kid) }] },
        { headers: { 'cache-control': 'max-age=3600' } });
    },
    token(claims = {}, header = {}) {
      const now = Math.floor(Date.now() / 1000);
      const body = [
        { alg: 'RS256', kid: String(kid), ...header },
        { iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '1234', exp: now + 3600, ...claims },
      ].map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
      return `${body}.${sign('RSA-SHA256', Buffer.from(body), key.privateKey).toString('base64url')}`;
    },
  };
  google.rotate();
  return google;
}

test('only a current token from Google for this app is accepted', async () => {
  const google = fakeGoogle();
  const verify = googleVerifier(CLIENT_ID, google.fetch);
  assert.equal((await verify(google.token())).sub, '1234');
  assert.equal((await verify(google.token({ iss: 'accounts.google.com' }))).sub, '1234');

  const [head, , signature] = google.token().split('.');
  const forged = Buffer.from(JSON.stringify({ iss: 'accounts.google.com', aud: CLIENT_ID, sub: '9', exp: 9e9 })).toString('base64url');
  const bad = [
    undefined, 'nonsense', 'a.b.c', `${head}.${forged}.${signature}`,
    google.token({ aud: 'another-app' }), google.token({ iss: 'https://evil.test' }),
    google.token({ exp: 1 }), google.token({ exp: undefined }), google.token({ sub: undefined }),
    google.token({}, { alg: 'none' }), google.token({}, { kid: 'unknown' }),
  ];
  for (const token of bad) await assert.rejects(verify(token), { status: 401 });
});

test('keys are cached, and reloaded when Google rotates them', async () => {
  const google = fakeGoogle();
  const verify = googleVerifier(CLIENT_ID, google.fetch);
  await verify(google.token());
  await verify(google.token());
  assert.equal(google.loads, 1);
  google.rotate();
  await verify(google.token());
  assert.equal(google.loads, 2);
});

test('signing in with Google', async (t) => {
  const google = fakeGoogle();
  const start = async (options) => {
    const server = createApp(openDatabase(':memory:'), options).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    after(() => { server.closeAllConnections(); server.close(); });
    return async (path, body) => {
      const res = await fetch(`http://localhost:${server.address().port}/api${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: res.status, cookie: res.headers.get('set-cookie'), ...await res.json() };
    };
  };
  const post = await start({
    googleClientId: CLIENT_ID, inviteCode: 'fugue', verifyGoogle: googleVerifier(CLIENT_ID, google.fetch),
  });

  await t.test('someone new picks a unique handle, then is recognised', async () => {
    await post('/register', { handle: 'clara', password: 'long enough', invite: 'fugue' });
    const credential = google.token();
    const first = await post('/google', { credential });
    assert.equal(first.needsHandle, true);
    assert.equal(first.cookie, null);
    assert.equal((await post('/google', { credential, handle: 'robert' })).status, 403);
    assert.equal((await post('/google', { credential, handle: 'Clara', invite: 'fugue' })).status, 409);
    const joined = await post('/google', { credential, handle: 'robert', invite: 'fugue' });
    assert.equal(joined.status, 201);
    assert.ok(joined.cookie);
    assert.equal((await post('/google', { credential: google.token() })).handle, 'robert');
  });

  await t.test('a Google account can’t be opened with a password', async () => {
    for (const password of ['', ':', 'long enough']) {
      assert.equal((await post('/login', { handle: 'robert', password })).status, 401);
    }
  });

  await t.test('it is off without a client ID', async () => {
    const off = await start({});
    assert.equal((await off('/google', { credential: google.token() })).status, 404);
  });
});
