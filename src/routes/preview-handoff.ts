import type { Hono } from 'hono';
import { z } from 'zod';
import { handoff } from '../../packages/shared/handoff';
import type { handoffTools } from '../runtime/handoff-tools';
import { ReviewRequestError } from '../runtime/evolution-review';
import { EvolutionFailure } from '../evolution-response';

const id = z.string().min(1).max(128);
const input = z.object({ runId: id, from: id, to: id, handoff: handoff.optional() }).strict();

export function registerHandoffPreview(app: Hono, preview: ReturnType<typeof handoffTools>) {
  app.post('/api/workflows/:id/handoffs/preview', async (c) => {
    c.header('Cache-Control', 'private, no-store');
    const parsed = input.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success)
      return c.json({ error: 'Select a saved run and enter a valid handoff.' }, 400);
    try {
      return c.json(await preview(c.req.param('id'), parsed.data, c.req.raw.signal));
    } catch (error) {
      if (error instanceof ReviewRequestError)
        return c.json({ error: error.message }, error.status);
      if (error instanceof EvolutionFailure) return c.json({ error: error.message }, 422);
      if (error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name))
        return c.json({ error: 'Handoff preview timed out or was cancelled.' }, 409);
      return c.json({ error: 'Unable to preview this handoff.' }, 500);
    }
  });
}
