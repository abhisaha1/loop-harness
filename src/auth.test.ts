import { expect, test } from 'vitest';
import { authMiddleware, loadAuthToken } from './auth';
import { Hono } from 'hono';

test('production refuses deployment without a strong token', () => {
  expect(() => loadAuthToken({ NODE_ENV: 'production' })).toThrow(/requires/);
  expect(() => loadAuthToken({ NODE_ENV: 'production', LOOP_AUTH_TOKEN: 'short' })).toThrow(/requires/);
  expect(loadAuthToken({ NODE_ENV: 'production', LOOP_AUTH_TOKEN: 'x'.repeat(32) })).toBe('x'.repeat(32));
});

test('API auth rejects missing and invalid credentials', async () => {
  const app = new Hono();
  app.use('/api/*', authMiddleware('correct-token'));
  app.get('/api/workflows', (c) => c.json([]));
  expect((await app.request('/api/workflows')).status).toBe(401);
  expect((await app.request('/api/workflows', { headers: { authorization: 'Bearer invalid' } })).status).toBe(401);
  expect((await app.request('/api/workflows', { headers: { authorization: 'Bearer correct-token' } })).status).toBe(200);
  expect((await app.request('/api/workflows', { headers: { cookie: 'loop_session=correct-token' } })).status).toBe(200);
  expect((await app.request('/api/workflows', { method: 'POST', headers: { cookie: 'loop_session=correct-token' } })).status).toBe(403);
});
