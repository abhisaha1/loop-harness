import { test, expect } from 'vitest';
import { mockProvider, cliProvider } from './providers';
test('mock and disabled providers', async () => {
  const c = new AbortController();
  expect((await mockProvider.run('hello', c.signal)).summary).toBe('hello');
  expect((await cliProvider('codex').run('hello', c.signal)).status).toBe('blocked');
  c.abort();
  expect((await mockProvider.run('hello', c.signal)).status).toBe('cancelled');
});
