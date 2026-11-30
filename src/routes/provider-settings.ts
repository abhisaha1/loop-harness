import type { Hono } from 'hono';
import type { OpenCodeProvider } from '../opencode-provider';
import type { openProviderSettings } from '../provider-settings';

export function registerProviderSettingsRoutes(
  app: Hono,
  provider: OpenCodeProvider,
  settings: ReturnType<typeof openProviderSettings>,
) {
  app.get('/api/provider/settings', (c) => c.json({ model: settings.getModel() }));
  app.get('/api/provider/models', async (c) => {
    try {
      return c.json({ models: await provider.models() });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to load OpenCode models.' },
        502,
      );
    }
  });
  app.put('/api/provider/settings', async (c) => {
    const body = await c.req.json().catch(() => null);
    if (typeof body?.model !== 'string') return c.json({ error: 'Model ID is required.' }, 400);
    try {
      const model = settings.setModel(body.model);
      provider.setModel(model);
      return c.json({ model });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to save provider settings.' },
        400,
      );
    }
  });
}
