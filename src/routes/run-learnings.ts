import type { Hono } from 'hono';
import type { openArtifacts } from '../artifacts';
import type { openMemory } from '../memory';
import type { openRunHistory } from '../run-history';
import { artifactLearnings } from '../artifact-learnings';

export function registerRunLearningRoutes(
  app: Hono,
  history: ReturnType<typeof openRunHistory>,
  artifacts: ReturnType<typeof openArtifacts>,
  memory: ReturnType<typeof openMemory>,
  canSave: (workflow: string) => boolean,
) {
  function candidates(workflow: string, runId: string) {
    if (history.get(runId)?.workflowId !== workflow) return;
    const entries = history
      .events(runId)
      .flatMap((event) => event.artifacts.map((id) => ({ id, step: event.nodeId })));
    const recorded = new Set<string>();
    const suggestions = entries.slice(-12).flatMap(({ id, step }) => {
      const artifact = artifacts.get(workflow, id);
      if (
        artifact?.metadata.run !== runId ||
        artifact.metadata.media !== 'application/json' ||
        artifact.bytes.length > 64 * 1024
      )
        return [];
      let decoded: unknown;
      try {
        decoded = JSON.parse(artifact.bytes.toString('utf8'));
      } catch {
        return [];
      }
      return artifactLearnings(decoded).flatMap((body, index) => {
        if (recorded.has(body)) return [];
        recorded.add(body);
        return [{ id: id + ':' + index, step, artifact: String(artifact.metadata.name), body }];
      });
    });
    const saved = new Set(memory.bodiesFromRun(workflow, runId));
    return suggestions.slice(0, 20).map((suggestion) => ({
      ...suggestion,
      saved: saved.has(suggestion.body),
    }));
  }

  const path = '/api/workflows/:id/runs/:runId/learnings';
  app.get(path, (c) => {
    const suggestions = candidates(c.req.param('id'), c.req.param('runId'));
    return suggestions ? c.json(suggestions) : c.notFound();
  });
  app.post(path, async (c) => {
    const workflow = c.req.param('id');
    const run = c.req.param('runId');
    const input = await c.req.json().catch(() => undefined);
    if (!canSave(workflow))
      return c.json({ error: 'Restore the workflow before saving a learning.' }, 409);
    const suggestion = candidates(workflow, run)?.find((item) => item.id === input?.id);
    if (!suggestion) return c.json({ error: 'Learning suggestion not found for this run.' }, 404);
    return c.json({ id: memory.saveFromRun(workflow, run, suggestion.body) }, 201);
  });
}
