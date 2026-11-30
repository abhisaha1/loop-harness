import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { openCodeProvider } from './opencode-provider';
import { openProviderSettings } from './provider-settings';
import { registerProviderSettingsRoutes } from './routes/provider-settings';

test('model settings update the active provider and persist in SQLite', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'loop-provider-settings-'));
  const path = join(directory, 'settings.sqlite');
  const settings = openProviderSettings(path);
  const provider = openCodeProvider({ apiKey: 'key', model: '', request: vi.fn() });
  const app = new Hono();
  registerProviderSettingsRoutes(app, provider, settings);
  try {
    const saved = await app.request('/api/provider/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'kimi-k3' }),
    });
    expect(await saved.json()).toEqual({ model: 'kimi-k3' });
    expect(provider.getModel()).toBe('kimi-k3');
    const persisted = openProviderSettings(path);
    expect(persisted.getModel()).toBe('kimi-k3');
    persisted.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('invalid model IDs are rejected without changing the configured model', async () => {
  const settings = openProviderSettings(':memory:');
  const provider = openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request: vi.fn() });
  const app = new Hono();
  registerProviderSettingsRoutes(app, provider, settings);
  try {
    const response = await app.request('/api/provider/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: '  ' }),
    });
    expect(response.status).toBe(400);
    expect(provider.getModel()).toBe('kimi-k3');
  } finally {
    settings.close();
  }
});
