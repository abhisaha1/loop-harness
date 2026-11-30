import { Hono } from 'hono';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';

export function createApp(store: ReturnType<typeof openVersions>) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerWorkflowRoutes(app, store);
  registerPreviewRoutes(app, store);
  return app;
}

export const app = createApp(openVersions(process.env.LOOP_DB_PATH ?? ':memory:'));
