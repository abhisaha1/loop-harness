import { randomUUID } from 'node:crypto';
import type { Workflow } from '../../packages/shared/index';
import type { EvolutionControls } from '../evolution-config';
import { validateReviewChange } from '../evolution-review-change';
import type { ReviewResources } from '../evolution-review-resources';
import type { openVersions } from '../versions';
import { ReviewRequestError } from './evolution-review';

export function saveImprovementDraft(options: {
  id: string;
  version: string;
  runId: string;
  reviewId: number;
  store: ReturnType<typeof openVersions>;
  controls?: EvolutionControls;
  catalog: ReviewResources;
}) {
  const { id, version, runId, reviewId, store, controls, catalog } = options;
  if (store.head(id) !== version || store.isArchived(id))
    throw new ReviewRequestError('Select a proposal for the current workflow version.', 409);
  const review = controls?.history.latestReview(id, version, runId);
  const graph = store.get(id, version);
  if (!graph || !review?.recommendation || review.id !== reviewId || review.decision)
    throw new ReviewRequestError('This proposal is no longer available.', 409);
  if (review.recommendation.change.kind === 'request_access')
    throw new ReviewRequestError('Configure or approve the requested access separately.', 409);
  const candidate = validateReviewChange(graph, review.recommendation.change, catalog).graph;
  const draft: Workflow = {
    ...candidate,
    id: randomUUID(),
    status: 'draft',
    schedule: { type: 'manual' },
  };
  return { graph: draft, version: store.activate(draft, undefined, true) };
}
