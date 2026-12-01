import { saveImprovementDraft } from '../runtime/save-improvement-draft';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { Workflow } from '../../packages/shared/index';
import { decideReview } from '../runtime/evolution-review-decision';
import { EvolutionFailure } from '../evolution-response';
import { ReviewRequestError, type recordedRunReviewer } from '../runtime/evolution-review';
import type { improvementTester } from '../runtime/test-improvement';
import type { EvolutionControls } from '../evolution-config';
import type { openVersions } from '../versions';
import type { ReviewResources } from '../evolution-review-resources';

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 128;
const isReview = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0;

const replayInputs = z
  .object({
    target: z.string().max(3800).optional(),
    regression: z.string().max(3800).optional(),
  })
  .strict()
  .optional();

function reviewError(c: Context, error: unknown) {
  if (error instanceof ReviewRequestError) return c.json({ error: error.message }, error.status);
  if (error instanceof EvolutionFailure) return c.json({ error: error.message }, 422);
  if (error instanceof DOMException && ['TimeoutError', 'AbortError'].includes(error.name))
    return c.json({ error: 'The replay was cancelled or timed out.' }, 409);
  return c.json({ error: 'Unable to complete the improvement request.' }, 500);
}

export function registerEvolutionReviewRoutes(
  app: Hono,
  store: ReturnType<typeof openVersions>,
  controls: EvolutionControls | undefined,
  review: ReturnType<typeof recordedRunReviewer>,
  canApply: (id: string) => boolean,
  validate: (graph: Workflow) => void,
  resources: () => Promise<ReviewResources>,
  test?: ReturnType<typeof improvementTester>,
  promptRevision?: () => number,
) {
  const path = '/api/workflows/:id/evolution/review';
  app.get(path, (c) => {
    const id = c.req.param('id');
    const head = store.head(id);
    if (!head) return c.notFound();
    const runId = c.req.query('runId');
    const version = c.req.query('version') ?? head;
    if (!isId(version) || (runId !== undefined && !isId(runId)))
      return c.json({ error: 'Select a saved run and workflow version.' }, 400);
    return c.json({
      review:
        (runId
          ? controls?.history.latestReview(id, version, runId)
          : (controls?.history.latestReview(id, head) ?? controls?.history.latestReview(id))) ??
        null,
    });
  });
  app.post(path, async (c) => {
    const input = await c.req.json().catch(() => undefined);
    if (!isId(input?.version) || (input.runId !== undefined && !isId(input.runId)))
      return c.json({ error: 'Select a saved run and workflow version.' }, 400);
    try {
      return c.json({
        review: await review(c.req.param('id'), input.version, c.req.raw.signal, input.runId),
      });
    } catch (error) {
      return reviewError(c, error);
    }
  });
  app.post(path + '/test', async (c) => {
    const input = await c.req.json().catch(() => undefined);
    const id = c.req.param('id');
    if (!id) return c.notFound();
    if (
      !isId(input?.version) ||
      !isId(input.runId) ||
      !isId(input.regressionRunId) ||
      !isReview(input.reviewId)
    )
      return c.json({ error: 'Select a suggestion and a successful comparison run.' }, 400);
    const inputs = replayInputs.safeParse(input.inputs);
    if (!inputs.success)
      return c.json({ error: 'Replay inputs must be at most 3800 characters.' }, 400);
    if (!test) return c.json({ error: 'Replay is unavailable.' }, 503);
    try {
      const review = await test(
        id,
        input.version,
        input.runId,
        input.reviewId,
        input.regressionRunId,
        c.req.raw.signal,
        inputs.data,
      );
      return c.json({ review });
    } catch (error) {
      return reviewError(c, error);
    }
  });
  app.post(path + '/draft', async (c) => {
    const id = c.req.param('id');
    if (!id) return c.notFound();
    const input = await c.req.json().catch(() => undefined);
    if (!isId(input?.version) || !isId(input.runId) || !isReview(input.reviewId))
      return c.json({ error: 'Select a proposal to save as a draft.' }, 400);
    try {
      return c.json(
        {
          draft: saveImprovementDraft({
            id,
            version: input.version,
            runId: input.runId,
            reviewId: input.reviewId,
            store,
            controls,
            catalog: await resources(),
          }),
        },
        201,
      );
    } catch (error) {
      return reviewError(c, error);
    }
  });
  app.post(path + '/decision', async (c) => {
    const id = c.req.param('id');
    if (!id) return c.notFound();
    const input = await c.req.json().catch(() => undefined);
    if (
      !isId(input?.version) ||
      (input.runId !== undefined && !isId(input.runId)) ||
      !isReview(input.reviewId) ||
      typeof input.accept !== 'boolean'
    )
      return c.json({ error: 'Select a decision for the current suggestion.' }, 400);
    try {
      const catalog = input.accept ? await resources() : undefined;
      return c.json(
        decideReview({
          id,
          version: input.version,
          runId: input.runId,
          reviewId: input.reviewId,
          accept: input.accept,
          store,
          controls,
          canApply,
          validate,
          catalog,
          promptRevision: promptRevision?.(),
        }),
      );
    } catch (error) {
      if (
        error instanceof Error &&
        !(error instanceof ReviewRequestError) &&
        !(error instanceof EvolutionFailure)
      )
        return c.json({ error: error.message }, 422);
      return reviewError(c, error);
    }
  });
}
