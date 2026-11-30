import { expect, test } from 'vitest';
import { app, createApp } from './app';
import { openRunHistory } from './run-history';
import { openVersions } from './versions';

test('health', async () => {
  const r = await app.request('/api/health');
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ status: 'ok' });
});

test('all private API routes share the same authentication boundary', async () => {
  const store = openVersions(':memory:');
  const history = openRunHistory(':memory:');
  const token = 'x'.repeat(64);
  try {
    const local = createApp(store, history, token);
    expect((await local.request('/api/health')).status).toBe(200);
    for (const route of [
      '/api/workflows',
      '/api/workflows/example/runs',
      '/api/newsroom/stories',
    ]) {
      expect((await local.request(route)).status).toBe(401);
    }
    expect(
      (
        await local.request('/api/workflows', {
          headers: { authorization: 'Bearer ' + token },
        })
      ).status,
    ).toBe(200);
  } finally {
    history.close();
    store.close();
  }
});
