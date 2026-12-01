import type { Hono } from 'hono';
import { z } from 'zod';
import type { openInstanceSettings } from '../settings/instance';
import { isPromptId } from '../settings/prompts';
import { registerMcpSettings } from './settings-mcp';
import { registerConnectionRoutes } from './settings-connections';

const change = z
  .object({
    text: z.string().trim().min(1).max(10000).nullable(),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export function registerSettingsRoutes(
  app: Hono,
  settings: ReturnType<typeof openInstanceSettings>,
  authenticated: boolean,
) {
  app.use('/api/settings/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!authenticated)
      return c.json({ error: 'Set an instance login token to manage Settings.' }, 403);
    await next();
  });
  const { prompts } = settings;
  app.get('/api/settings/prompts', (c) => c.json(prompts.list()));
  app.get('/api/settings/prompts/:id/history', (c) => {
    const id = c.req.param('id');
    return isPromptId(id) ? c.json(prompts.history(id)) : c.notFound();
  });
  app.put('/api/settings/prompts/:id', async (c) => {
    const id = c.req.param('id');
    if (!isPromptId(id)) return c.notFound();
    const parsed = change.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success)
      return c.json({ error: 'Provide prompt text and its current revision.' }, 400);
    if (!prompts.save(id, parsed.data.text, parsed.data.expectedRevision))
      return c.json({ error: 'This prompt changed. Reload Settings and retry.' }, 409);
    return c.json(prompts.list().find((item) => item.id === id));
  });
  app.get('/api/settings/integrations', (c) => c.json(settings.status()));
  registerConnectionRoutes(app, settings);
  registerMcpSettings(app, settings);
}
