import type { Hono } from 'hono';
import type { openVersions } from '../versions';
import { executePreview } from '../execution/preview';
import type { openRunHistory } from '../run-history';

export function registerPreviewRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  history?: ReturnType<typeof openRunHistory>,
) {
  let running = false;
  app.post('/api/workflows/:id/preview', async (c) => {
    if (running) return c.json({ error: 'Execution slot busy' }, 409);
    const id = c.req.param('id'),
      version = store.head(id),
      graph = version ? store.get(id, version) : undefined;
    if (!version || !graph) return c.json({ error: 'Not found' }, 404);
    if (graph.nodes.some((n) => n.type !== 'agent' || n.provider !== 'mock'))
      return c.json({ error: 'Preview supports mock agents only' }, 400);
    running = true;
    try {
      return c.json(await executePreview(graph, version, history));
    } finally {
      running = false;
    }
  });
}
