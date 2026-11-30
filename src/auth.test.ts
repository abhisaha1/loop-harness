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
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  expect((await app.request('/api/health')).status).toBe(401);
  expect((await app.request('/api/health', { headers: { authorization: 'Bearer invalid' } })).status).toBe(401);
  expect((await app.request('/api/health', { headers: { authorization: 'Bearer correct-token' } })).status).toBe(200);
});
