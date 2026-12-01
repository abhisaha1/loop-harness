import type { Hono } from 'hono';
import { workflow } from '../../packages/shared/index';
import type { openVersions } from '../versions';
import type { createRuntime } from '../runtime/runtime';

export function registerWorkflowRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  runtime?: ReturnType<typeof createRuntime>,
) {
  app.get('/api/workflows', (c) => c.json(store.list(c.req.query('trash') === 'include')));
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
  const trash = '/api/workflows/:id/trash';
  app.post(trash, async (c) => {
    const id = c.req.param('id');
    const input = await c.req.json().catch(() => null);
    const version = store.head(id);
    const graph = version && store.get(id, version);
    if (!version || !graph) return c.json({ error: 'Workflow not found.' }, 404);
    if (input?.version !== version || typeof input?.archived !== 'boolean')
      return c.json({ error: 'Reload the workflow before changing its Trash status.' }, 409);
    const archived = input.archived;
    if (archived !== store.isArchived(id)) {
      if (archived && runtime?.hasInProgress(id))
        return c.json(
          { error: 'Wait for the running or waiting run to finish before deleting.' },
          409,
        );
      if (graph.status === 'active') runtime?.apply(graph, version);
      runtime?.pause(id, true);
      runtime?.cancelPending(id, 'The workflow was moved to Trash.');
      if (!store.setArchived(id, version, archived))
        return c.json({ error: 'Workflow changed. Reload and try again.' }, 409);
    }
    return c.json({ graph, version, ...(archived && { archived: true }) });
  });
  app.post('/api/workflows/:id/versions', async (c) => {
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const current = store.head(id);
    if (!current || body?.expectedVersion !== current)
      return c.json({ error: 'Workflow version changed. Reload it before saving.' }, 409);
    const parsed = workflow.safeParse(body?.graph);
    if (!parsed.success || parsed.data.id !== id || parsed.data.status !== 'draft')
      return c.json({ error: 'A draft version for this workflow is required' }, 400);
    let version: string;
    try {
      version = store.saveDraft(parsed.data, current);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      return c.json(
        {
          error:
            message === 'Stale version'
              ? 'Workflow changed on the server. Reload before saving.'
              : 'Unable to save draft version. Check the workflow data and retry.',
        },
        409,
      );
    }
    runtime?.cancelPending(id);
    return c.json({ version, graph: parsed.data });
  });
  app.get('/api/workflows/:id', (c) => {
    const id = c.req.param('id'),
      version = store.head(id);
    return version
      ? c.json({
          version,
          graph: store.get(id, version),
          ...(store.isArchived(id) && { archived: true }),
        })
      : c.json({ error: 'Not found' }, 404);
  });
}
