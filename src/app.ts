import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { openVersions } from './versions';
import { registerWorkflowRoutes } from './routes/workflows';
import { registerPreviewRoutes } from './routes/preview';
import { registerRunRoutes } from './routes/runs';
import { openRunHistory } from './run-history';
import { registerNewsroomRoutes } from './routes/newsroom';
import { authMiddleware, loadAuthToken, verifySession } from './auth';
import { registerSessionRoutes } from './session';
import { registerPlanRoutes } from './routes/plan';
import { cliProvider, type Provider } from './providers';

export function createApp(
  store: ReturnType<typeof openVersions>,
  history = openRunHistory(process.env.LOOP_DB_PATH ?? ':memory:'),
  token?: string,
  planner?: Provider,
) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ status: 'ok' }));
  registerSessionRoutes(app, token);
  app.get('/', async (c, next) => {
    if (token && !verifySession(token, getCookie(c, 'loop_session') ?? '')) {
      return c.redirect('/login');
    }
    await next();
  });
  app.use('/api/*', authMiddleware(token));
  registerPlanRoutes(app, planner);
  registerWorkflowRoutes(app, store);
  registerPreviewRoutes(app, store, history);
  registerRunRoutes(app, history);
  registerNewsroomRoutes(app);
  return app;
}

const databasePath = process.env.LOOP_DB_PATH ?? ':memory:';
export const store = openVersions(databasePath);
export const history = openRunHistory(databasePath);
export const app = createApp(
  store,
  history,
  loadAuthToken(),
  process.env.LOOP_PLANNER === 'codex' ? cliProvider('codex', true) : undefined,
);
