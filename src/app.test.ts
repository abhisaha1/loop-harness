import { expect, test } from 'vitest';
import { app } from './app';
test('health', async () => {
  const r = await app.request('/api/health');
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ status: 'ok' });
});
