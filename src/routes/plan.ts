import type { Hono } from 'hono';
import type { Provider } from '../providers';
import { planDraft } from '../planner';

export function registerPlanRoutes(app: Hono, planner?: Provider) {
  let running = false;
  app.post('/api/plan', async (c) => {
    if (!planner) return c.json({ error: 'Planning provider not configured' }, 503);
    const body = await c.req.json().catch(() => null);
    if (typeof body?.goal !== 'string') return c.json({ error: 'Goal required' }, 400);
    if (running) return c.json({ error: 'Planning slot busy' }, 409);
    running = true;
    try {
      return c.json(await planDraft(body.goal, planner, AbortSignal.timeout(60000)));
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      if (reason === 'OpenCode free usage limit reached')
        return c.json(
          {
            error:
              'OpenCode free usage limit reached. Wait for reset or configure a provider with available quota.',
          },
          429,
        );
      if (reason === 'OpenCode authentication failed')
        return c.json({ error: 'OpenCode authentication failed. Check OPENCODE_API_KEY.' }, 401);
      return c.json({ error: 'Planning failed or invalid output' }, 422);
    } finally {
      running = false;
    }
  });
}
