import type { Hono } from 'hono';
import type { SkillLibrary } from '../skills';

export function registerSkillRoutes(app: Hono, library?: SkillLibrary) {
  app.get('/api/skills', async (c) => c.json(library ? await library.list() : []));
  app.get('/api/skills/catalog', async (c) => {
    if (!library) return c.json({ error: 'Skill storage is unavailable' }, 503);
    try {
      const source = c.req.query('source') ?? '';
      const skills = await library.browse(source);
      return c.json(skills);
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to browse skills' },
        400,
      );
    }
  });
  app.post('/api/skills', async (c) => {
    if (!library) return c.json({ error: 'Skill storage is unavailable' }, 503);
    const input = await c.req.json().catch(() => null);
    if (
      typeof input?.source !== 'string' ||
      typeof input?.path !== 'string' ||
      typeof input?.ref !== 'string' ||
      typeof input?.revision !== 'string'
    )
      return c.json({ error: 'A GitHub source, skill path and ref are required' }, 400);
    try {
      return c.json(
        await library.install(input.source, input.path, input.ref, input.revision),
        201,
      );
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Unable to install skill' },
        400,
      );
    }
  });
  app.delete('/api/skills/:id', async (c) => {
    if (!library) return c.json({ error: 'Skill storage is unavailable' }, 503);
    const removed = await library.remove(c.req.param('id'));
    return removed ? c.body(null, 204) : c.notFound();
  });
}
