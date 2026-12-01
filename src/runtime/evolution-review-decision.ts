import { replayStamp } from '../improvements/results';
import type { Workflow } from '../../packages/shared/index';
import type { EvolutionControls } from '../evolution-config';
import { validateReviewChange } from '../evolution-review-change';
import type { openVersions } from '../versions';
import type { ReviewResources } from '../evolution-review-resources';
import { ReviewRequestError } from './evolution-review';

export function decideReview(options: {
  id: string;
  version: string;
  reviewId: number;
  runId?: string;
  promptRevision?: number;
  accept: boolean;
  store: ReturnType<typeof openVersions>;
  controls: EvolutionControls | undefined;
  canApply: (id: string) => boolean;
  validate: (graph: Workflow) => void;
  catalog?: ReviewResources;
}) {
  const { id, version, reviewId, accept, store, controls, canApply, validate } = options;
  if (!controls) throw new ReviewRequestError('Evolution history is unavailable.', 503);
  if (store.head(id) !== version || store.isArchived(id))
    throw new ReviewRequestError(
      'The workflow changed. Review the current version before applying a suggestion.',
      409,
    );
  const review = controls.history.latestReview(id, version, options.runId);
  if (!review?.recommendation || review.id !== reviewId || review.decision)
    throw new ReviewRequestError('This suggestion has already been decided or superseded.', 409);
  const event = {
    workflow: id,
    version,
    experiment: { reviewId, runId: review.runId, reason: review.reason },
  };
  if (!accept) {
    controls.history.record({ ...event, decision: 'review_dismissed' });
    return { review: controls.history.latestReview(id, version, options.runId), applied: null };
  }
  if (review.recommendation.change.kind === 'request_access')
    throw new ReviewRequestError('Configure or approve the requested access separately.', 409);
  if (!review.recommendation.evidenceContext)
    throw new ReviewRequestError(
      'Analyze the run again before applying a suggestion from the older evidence view.',
      409,
    );
  if (!canApply(id))
    throw new ReviewRequestError(
      'Wait for queued or active runs to finish before applying a change.',
      409,
    );
  const graph = store.get(id, version);
  if (graph?.status !== 'active')
    throw new ReviewRequestError('Activate this workflow before applying suggestions.', 409);
  const update = validateReviewChange(graph, review.recommendation.change, options.catalog).graph;
  validate(update);
  const { rubric, fixture } = controls.status(graph).settings;
  if (
    !review.test?.passed ||
    review.test.stamp !== replayStamp(update, rubric, fixture, options.promptRevision ?? 0)
  )
    throw new ReviewRequestError(
      'Test this suggestion and pass both replay checks before applying.',
      409,
    );
  const next = store.commitEvolution(update, version, { ...event, decision: 'review_applied' });
  return {
    review: controls.history.latestReview(id, version, options.runId),
    applied: { graph: update, version: next },
  };
}
