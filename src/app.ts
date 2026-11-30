import { Hono } from 'hono';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';
import { registerRunRoutes } from './routes/runs';
import { openRunHistory } from './run-history';
import { registerNewsroomRoutes } from './routes/newsroom';

export function createApp(
  store: ReturnType<typeof openVersions>,
  history = openRunHistory(process.env.LOOP_DB_PATH ?? ':memory:'),
) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerWorkflowRoutes(app, store);
  registerPreviewRoutes(app, store, history);
  registerRunRoutes(app, history);
  registerNewsroomRoutes(app);
  return app;
}

export const app = createApp(openVersions(process.env.LOOP_DB_PATH ?? ':memory:'));
