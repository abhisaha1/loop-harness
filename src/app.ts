import { Hono } from 'hono';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';

import { registerPlanRoutes } from './routes/plan';
import { cliProvider, type Provider } from './providers';

export function createApp(store: ReturnType<typeof openVersions>, planner?: Provider) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerPlanRoutes(app, planner);
  registerWorkflowRoutes(app, store);
  registerPreviewRoutes(app, store);
  return app;
}

export const app = createApp(
  openVersions(process.env.LOOP_DB_PATH ?? ':memory:'),
  process.env.LOOP_PLANNER === 'codex' ? cliProvider('codex', true) : undefined,
);
