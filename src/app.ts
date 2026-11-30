import { Hono } from 'hono';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';
import { authMiddleware, loadAuthToken } from './auth';

export function createApp(store: ReturnType<typeof openVersions>, token?: string) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  app.use('/api/*', authMiddleware(token));
  registerWorkflowRoutes(app, store);
  registerPreviewRoutes(app, store);
  return app;
}

export const app = createApp(openVersions(process.env.LOOP_DB_PATH ?? ':memory:'), loadAuthToken());
