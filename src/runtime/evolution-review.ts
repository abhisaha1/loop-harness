import { previewRecordedHandoff, recordedHandoffInput } from '../handoff/recorded';
import type { ReviewSummarizer } from '../improvements/review-summarizer';
import type { PromptSnapshot } from '../settings/prompts';
import type { openArtifacts } from '../artifacts';
import type { EvolutionControls } from '../evolution-config';
import { reviewRecordedRun } from '../evolution-review';
import { recordedReviewEvidence } from '../evolution-review-evidence';
import type { openMemory } from '../memory';
import type { Provider } from '../providers';
import type { openRunHistory } from '../run-history';
import type { openVersions } from '../versions';
import type { ReviewResources } from '../evolution-review-resources';

export class ReviewRequestError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 | 503,
  ) {
    super(message);
  }
}

export function recordedRunReviewer(
  options: {
    versions: ReturnType<typeof openVersions>;
    history: ReturnType<typeof openRunHistory>;
    artifacts: ReturnType<typeof openArtifacts>;
    memory?: ReturnType<typeof openMemory>;
    evolution?: EvolutionControls;
    provider?: Provider;
    handoffMapper?: () => Provider | undefined;
    resources: (
      graph: NonNullable<ReturnType<ReturnType<typeof openVersions>['get']>>,
    ) => Promise<ReviewResources>;
    busy: () => boolean;
    snapshot?: () => PromptSnapshot;
    reserve: (work: Promise<unknown>) => void;
  },
  summarize?: ReviewSummarizer,
) {
  const { versions, history, artifacts, memory, evolution, provider } = options;
  return async (id: string, version: string, clientSignal: AbortSignal, runId?: string) => {
    if (!provider || !evolution)
      throw new ReviewRequestError('Configure OpenCode to review recorded runs.', 503);
    if (options.busy())
      throw new ReviewRequestError('Wait for the current agent run to finish.', 409);
    if (versions.isArchived(id))
      throw new ReviewRequestError('Restore the workflow before analyzing a run.', 409);
    if (version !== versions.head(id))
      throw new ReviewRequestError(
        'The workflow version changed. Reload the workflow and try again.',
        409,
      );
    const graph = versions.get(id, version);
    if (!graph) throw new ReviewRequestError('Workflow not found.', 404);
    const run = runId ? history.get(runId) : history.latestSuccess(id, version);
    if (!run || run.workflowId !== id || run.version !== version)
      throw new ReviewRequestError('Select a recorded run of this workflow version.', 404);
    if (run.source !== 'native' || !['succeeded', 'failed', 'blocked'].includes(run.state))
      throw new ReviewRequestError('Select a successful, failed, or blocked run.', 409);
    const connectorSteps = new Set(
      graph.nodes.filter((node) => node.type === 'action').map((node) => node.id),
    );
    const evidence = recordedReviewEvidence(
      id,
      run.id,
      history.events(run.id),
      artifacts,
      memory,
      connectorSteps,
    );
    if (!evidence.sources.length)
      throw new ReviewRequestError('That run has no saved inputs or outputs to review.', 409);
    const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(60000)]);
    const prompts = options.snapshot?.();
    const task = options
      .resources(graph)
      .then((catalog) =>
        reviewRecordedRun(provider, graph, run.id, evidence, signal, catalog, prompts, summarize),
      )
      .then(async (review) => {
        const mapping = review.recommendation?.preview.mappedHandoff;
        if (mapping) {
          const input = recordedHandoffInput(history, artifacts, id, run.id, mapping.from);
          mapping.sample = input
            ? await previewRecordedHandoff(
                input,
                mapping.handoff,
                signal,
                mapping.handoff.mode === 'extract' ? options.handoffMapper?.() : undefined,
                prompts,
              )
            : {
                source: 'Recorded output',
                sample: '',
                error: 'The sending step has no recorded output in this run.',
              };
        }
        if (signal.aborted)
          throw new ReviewRequestError('The review timed out or was cancelled.', 409);
        if (versions.head(id) !== version)
          throw new ReviewRequestError(
            'The workflow changed during the review. Reload and try again.',
            409,
          );
        evolution.history.record({
          workflow: id,
          version,
          decision: review.recommendation ? 'review_suggestion' : 'review_no_change',
          experiment: review,
        });
        return evolution.history.latestReview(id, version, run.id);
      });
    options.reserve(task);
    return task;
  };
}
