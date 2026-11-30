import type { Hono } from 'hono';
import type { openRunHistory } from '../run-history';

export function registerRunRoutes(app: Hono, history: ReturnType<typeof openRunHistory>) {
  app.get('/api/workflows/:id/runs', (c) => c.json(history.list(c.req.param('id'))));
  app.get('/api/workflows/:id/runs/:runId', (c) => {
    const run = history.get(c.req.param('runId'));
    if (!run || run.workflowId !== c.req.param('id')) return c.json({ error: 'Not found' }, 404);
    return c.json({ ...run, events: history.events(run.id) });
  });
}
