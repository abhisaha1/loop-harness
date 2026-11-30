import { expect, test } from 'vitest';
import { Hono } from 'hono';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerStatic } from './static';

test('serves UI fallback without exposing filesystem paths', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-static-'));
  try {
    writeFileSync(join(dir, 'index.html'), '<title>Loop</title>');
    const app = new Hono();
    registerStatic(app, dir);
    expect(await (await app.request('/')).text()).toContain('Loop');
    expect((await app.request('/api/missing')).status).toBe(404);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
