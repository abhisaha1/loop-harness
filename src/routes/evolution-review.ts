import type { Hono } from 'hono';
import type { Workflow } from '../../packages/shared/index';
import { decideReview } from '../runtime/evolution-review-decision';
import { EvolutionFailure } from '../evolution-response';
import { ReviewRequestError, type recordedRunReviewer } from '../runtime/evolution-review';
import type { EvolutionControls } from '../evolution-config';
import type { openVersions } from '../versions';
import type { ReviewResources } from '../evolution-review-resources';

export function registerEvolutionReviewRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  controls: EvolutionControls | undefined,
  review: ReturnType<typeof recordedRunReviewer>,
  canApply: (id: string) => boolean,
  validate: (graph: Workflow) => void,
  resources: () => Promise<ReviewResources>,
) {
  const path = '/api/workflows/:id/evolution/review';
  app.get(path, (c) => {
    const id = c.req.param('id');
    const version = store.head(id);
    return version
      ? c.json({
          review:
            controls?.history.latestReview(id, version) ??
            controls?.history.latestReview(id) ??
            null,
        })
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
  app.post(path + '/decision', async (c) => {
    const id = c.req.param('id');
    if (!id) return c.notFound();
    const input = await c.req.json().catch(() => undefined);
    if (
      typeof input?.version !== 'string' ||
      input.version.length > 128 ||
      !Number.isSafeInteger(input.reviewId) ||
      input.reviewId < 1 ||
      typeof input.accept !== 'boolean'
    )
      return c.json({ error: 'Choose Yes or No for the current suggestion.' }, 400);
    try {
      return c.json(
        decideReview({
          id,
          version: input.version,
          reviewId: input.reviewId,
          accept: input.accept,
          store,
          controls,
          canApply,
          validate,
          catalog: input.accept ? await resources() : undefined,
        }),
      );
    } catch (error) {
      if (error instanceof ReviewRequestError)
        return c.json({ error: error.message }, error.status);
      if (error instanceof Error) return c.json({ error: error.message }, 422);
      return c.json({ error: 'Unable to save the decision.' }, 500);
    }
  });
}
