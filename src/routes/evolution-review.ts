import type { Hono } from 'hono';
import { EvolutionFailure } from '../evolution-response';
import { ReviewRequestError, type recordedRunReviewer } from '../runtime/evolution-review';
import type { EvolutionControls } from '../evolution-config';
import type { openVersions } from '../versions';

export function registerEvolutionReviewRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  controls: EvolutionControls | undefined,
  review: ReturnType<typeof recordedRunReviewer>,
) {
  const path = '/api/workflows/:id/evolution/review';
  app.get(path, (c) => {
    const id = c.req.param('id');
    const version = store.head(id);
    return version
      ? c.json({ review: controls?.history.latestReview(id, version) ?? null })
      : c.notFound();
  });
  app.post(path, async (c) => {
    const input = await c.req.json().catch(() => undefined);
    if (typeof input?.version !== 'string' || input.version.length > 128)
      return c.json({ error: 'Select a saved workflow version.' }, 400);
    try {
      return c.json({ review: await review(c.req.param('id'), input.version, c.req.raw.signal) });
    } catch (error) {
      if (error instanceof ReviewRequestError)
        return c.json({ error: error.message }, error.status);
      if (error instanceof EvolutionFailure) return c.json({ error: error.message }, 422);
      return c.json({ error: 'Unable to review the recorded workflow run.' }, 500);
    }
  });
}
