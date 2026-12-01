import type { Hono } from 'hono';
import type { EvolutionControls } from '../evolution-config';
import type { openVersions } from '../versions';

export function registerEvolutionSettingsRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  controls?: EvolutionControls,
  latestLearning?: (workflowId: string) => { id: string; body: string } | undefined,
) {
  const route = '/api/workflows/:id/evolution/settings';
  function current(id: string) {
    const version = store.head(id);
    return version ? store.get(id, version) : undefined;
  }
  app.get(route, (c) => {
    const graph = current(c.req.param('id'));
    if (!graph) return c.notFound();
    if (!controls) return c.json({ error: 'Evolution is unavailable.' }, 503);
    return c.json({ ...controls.status(graph), learning: latestLearning?.(graph.id) ?? null });
  });
  app.put(route, async (c) => {
    const input = await c.req.json().catch(() => undefined);
    const graph = current(c.req.param('id'));
    if (!graph) return c.notFound();
    if (!controls) return c.json({ error: 'Evolution is unavailable.' }, 503);
    try {
      if (input?.enabled && !latestLearning?.(graph.id))
        return c.json(
          { error: 'Save a learning for this workflow before enabling evolution.' },
          400,
        );
      controls.save(graph, input);
      return c.json({ ...controls.status(graph), learning: latestLearning?.(graph.id) ?? null });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to save settings.' },
        400,
      );
    }
  });
}
