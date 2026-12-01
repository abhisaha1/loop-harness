import { registerHandoffPreview } from './preview-handoff';
import type { Hono } from 'hono';
import type { openArtifacts } from '../artifacts';
import type { openVersions } from '../versions';
import type { createRuntime } from '../runtime/runtime';
import { registerEvolutionReviewRoutes } from './evolution-review';
import { registerEvolutionSettingsRoutes } from './evolution-settings';
import { runEvolutionDemo } from '../evolution-demo';
import { workflow } from '../../packages/shared/index';

export function registerRuntimeRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  runtime: ReturnType<typeof createRuntime>,
  artifacts: ReturnType<typeof openArtifacts>,
) {
  registerEvolutionReviewRoutes(
    app,
    store,
    runtime.evolutionControls,
    runtime.review,
    runtime.canApplyReview,
    runtime.validate,
    runtime.reviewResources,
    runtime.testReview,
    runtime.promptRevision,
  );
  registerHandoffPreview(app, runtime.previewHandoff);
  registerEvolutionSettingsRoutes(app, store, runtime.evolutionControls, runtime.latestLearning);
  app.get('/api/workflows/:id/evolution', (c) =>
    c.json(runtime.evolutionHistory(c.req.param('id'))),
  );
  app.post('/api/runtime/evolution-demo', async (c) => {
    try {
      return c.json(await runEvolutionDemo());
    } catch (error) {
      console.error('Evolution demo failed', error);
      return c.json({ error: 'The evolution demo could not finish.' }, 500);
    }
  });
  app.get('/api/runtime/capabilities', (c) => c.json(runtime.capabilities));
  app.post('/api/workflows/:id/activate', async (c) => {
    const id = c.req.param('id');
    const current = store.head(id);
    const input = await c.req.json().catch(() => null);
    if (!current || store.isArchived(id) || input?.version !== current)
      return c.json({ error: 'Workflow version changed' }, 409);
    const draft = store.get(id, current);
    if (!draft || draft.status !== 'draft') return c.json({ error: 'Select a saved draft' }, 409);
    const parsed = workflow.safeParse({ ...draft, status: 'active' });
    if (!parsed.success) return c.json({ error: 'Invalid workflow' }, 400);
    try {
      runtime.validate(parsed.data);
      const version = store.activate(parsed.data, current, true);
      runtime.apply(parsed.data, version);
      return c.json({ graph: parsed.data, version });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Activation failed' }, 400);
    }
  });
  app.get('/api/workflows/:id/runtime', (c) => {
    const state = runtime.state(c.req.param('id'));
    return state ? c.json(state) : c.json({ error: 'Workflow is inactive' }, 404);
  });
  app.post('/api/workflows/:id/run', (c) => {
    const id = runtime.enqueue(c.req.param('id'));
    return id
      ? c.json({ id }, 202)
      : c.json({ error: 'Workflow is inactive, paused or already queued' }, 409);
  });
  app.post('/api/workflows/:id/schedule', async (c) => {
    const id = c.req.param('id');
    const input = await c.req.json().catch(() => null);
    if (typeof input?.paused !== 'boolean' || store.isArchived(id) || !runtime.state(id))
      return c.json({ error: 'Expected an active workflow and paused boolean' }, 400);
    runtime.pause(id, input.paused);
    return c.json(runtime.state(id));
  });
  app.get('/api/workflows/:id/artifacts', (c) => c.json(artifacts.list(c.req.param('id'))));
  app.get('/api/workflows/:id/artifacts/:artifact', (c) => {
    const artifact = artifacts.get(c.req.param('id'), c.req.param('artifact'));
    if (!artifact) return c.notFound();
    c.header('Cache-Control', 'private, no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    return c.body(new Uint8Array(artifact.bytes), 200, {
      'Content-Type': ['application/json', 'text/markdown', 'text/plain'].includes(
        String(artifact.metadata.media),
      )
        ? String(artifact.metadata.media)
        : 'application/octet-stream',
      'Content-Disposition':
        "attachment; filename*=UTF-8''" +
        encodeURIComponent(String(artifact.metadata.name)).replace(
          /[!'()*]/g,
          (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase(),
        ),
    });
  });
}
