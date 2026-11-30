import type { Hono } from 'hono';
import { readNewsroomStories } from '../integrations/newsroom-ledger';

export function registerNewsroomRoutes(app: Hono, path = process.env.NEWSROOM_LEDGER_PATH) {
  app.get('/api/newsroom/stories', (c) => {
    if (!path) return c.json({ configured: false, stories: [] });
    try {
      return c.json({ configured: true, stories: readNewsroomStories(path) });
    } catch {
      return c.json({ error: 'Newsroom read-only ledger unavailable' }, 503);
    }
  });
}
