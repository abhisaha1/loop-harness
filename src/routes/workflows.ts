import type { Hono } from 'hono';
import { workflow } from '../../packages/shared/index';
import type { openVersions } from '../versions';

export function registerWorkflowRoutes(app: Hono, store: ReturnType<typeof openVersions>) {
  app.get('/api/workflows', (c) => c.json(store.list()));
  app.post('/api/workflows', async (c) => {
    const parsed = workflow.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success || parsed.data.status !== 'draft')
      return c.json({ error: 'Valid draft required' }, 400);
    if (store.head(parsed.data.id)) return c.json({ error: 'Workflow exists' }, 409);
    try {
      return c.json(
        { version: store.activate(parsed.data, undefined, true), graph: parsed.data },
        201,
      );
    } catch {
      return c.json({ error: 'Unable to save draft' }, 409);
    }
  });
  app.get('/api/workflows/:id', (c) => {
    const id = c.req.param('id'),
      version = store.head(id);
    return version
      ? c.json({ version, graph: store.get(id, version) })
      : c.json({ error: 'Not found' }, 404);
  });
}
