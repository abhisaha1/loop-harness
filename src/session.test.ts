import { expect, test } from 'vitest';
import { Hono } from 'hono';
import { authMiddleware, createSession, verifySession } from './auth';
import { registerSessionRoutes } from './session';

test('sessions are signed, expire and do not contain the access token', () => {
  const secret = 'x'.repeat(64);
  const session = createSession(secret, 1_000_000_000_000);
  expect(session).not.toContain(secret);
  expect(verifySession(secret, session, 1_000_000_000_001)).toBe(true);
  expect(verifySession(secret, session, 1_000_100_000_000)).toBe(false);
  expect(verifySession(secret, session + 'tampered', 1_000_000_000_001)).toBe(false);
});

test('local login authenticates browser API requests without exposing the secret', async () => {
  const token = 'a'.repeat(64);
  const app = new Hono();
  registerSessionRoutes(app, token);
  app.use('/api/*', authMiddleware(token));
  app.get('/api/private', (c) => c.text('ok'));
  app.post('/api/private', (c) => c.text('ok'));

  expect((await app.request('/api/private')).status).toBe(401);
  const signedIn = await app.request('/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'token=' + token,
  });
  expect(signedIn.status).toBe(302);
  const cookie = signedIn.headers.get('set-cookie') ?? '';
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  expect(cookie).not.toContain(token);
  expect(
    (await app.request('/api/private', { headers: { cookie } })).status,
  ).toBe(200);
  expect(
    (await app.request('/api/private', { method: 'POST', headers: { cookie } })).status,
  ).toBe(403);
  expect(
    (
      await app.request('/api/private', {
        method: 'POST',
        headers: { cookie, origin: 'http://localhost', host: 'localhost' },
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await app.request('/api/private', {
        method: 'POST',
        headers: { cookie, origin: 'https://evil.example', host: 'localhost' },
      })
    ).status,
  ).toBe(403);
});
