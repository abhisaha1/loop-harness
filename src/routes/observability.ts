import type { Hono } from 'hono';
import type { openHandoffs } from '../handoffs';
import type { openMemory } from '../memory';
import type { openArtifacts } from '../artifacts';
import type { openRunHistory } from '../run-history';
import { registerRunLearningRoutes } from './run-learnings';

export function registerObservabilityRoutes(
  app: Hono,
  stores:
    | {
        artifacts?: ReturnType<typeof openArtifacts>;
        handoffs?: ReturnType<typeof openHandoffs>;
        memory?: ReturnType<typeof openMemory>;
      }
    | undefined,
  history: ReturnType<typeof openRunHistory>,
  isArchived: (workflow: string) => boolean,
) {
  if (stores?.artifacts && stores.memory)
    registerRunLearningRoutes(
      app,
      history,
      stores.artifacts,
      stores.memory,
      (id) => !isArchived(id),
    );
  app.get('/api/workflows/:id/handoffs', (c) => {
    if (!stores?.handoffs) return c.json({ error: 'Handoff storage unavailable' }, 503);
    const run = c.req.query('run');
    return c.json(stores.handoffs.list(c.req.param('id'), run));
  });
  app.get('/api/workflows/:id/learnings', (c) => {
    if (!stores?.memory) return c.json({ error: 'Learning storage unavailable' }, 503);
    return c.json(stores.memory.list(c.req.param('id'), c.req.query('q') ?? ''));
  });
  app.post('/api/workflows/:id/learnings', async (c) => {
    if (!stores?.memory) return c.json({ error: 'Learning storage unavailable' }, 503);
    const input = await c.req.json().catch(() => null);
    if (typeof input?.body !== 'string' || typeof input?.source !== 'string')
      return c.json({ error: 'Learning body and source are required' }, 400);
    try {
      const id = stores.memory.add(c.req.param('id'), input.source, input.body);
      return c.json({ id }, 201);
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to save learning' },
        400,
      );
    }
  });
}
