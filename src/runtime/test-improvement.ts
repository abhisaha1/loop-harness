import type { openRunHistory } from '../run-history';
import type { openVersions } from '../versions';
import type { openArtifacts } from '../artifacts';
import type { Provider } from '../providers';
import type { PromptSnapshot } from '../settings/prompts';
import type { EvolutionControls } from '../evolution-config';
import type { Workflow } from '../../packages/shared/index';
import type { ReviewResources } from '../evolution-review-resources';
import { validateReviewChange } from '../evolution-review-change';
import { compareImprovement } from '../improvements/compare';
import { ReviewRequestError } from './evolution-review';

export function improvementTester(options: {
  versions: ReturnType<typeof openVersions>;
  history: ReturnType<typeof openRunHistory>;
  artifacts: ReturnType<typeof openArtifacts>;
  evolution?: EvolutionControls;
  provider?: Provider;
  executor?: Provider;
  handoffMapper?: () => Provider | undefined;
  skill: (id: string) => Promise<string | undefined>;
  snapshot?: () => PromptSnapshot;
  resources: (graph: Workflow) => Promise<ReviewResources>;
  validate: (graph: Workflow) => void;
  busy: () => boolean;
  reserve: (work: Promise<unknown>) => void;
}) {
  const { versions, history, artifacts, evolution: controls, provider: judge } = options;
  return async (
    id: string,
    version: string,
    runId: string,
    reviewId: number,
    regressionRunId: string,
    clientSignal: AbortSignal,
    inputs?: { target?: string; regression?: string },
  ) => {
    if (!controls || !judge)
      throw new ReviewRequestError('Configure a judge model in Settings.', 503);
    if (options.busy())
      throw new ReviewRequestError('Wait for the current agent run to finish.', 409);
    if (versions.head(id) !== version || versions.isArchived(id))
      throw new ReviewRequestError('Test a suggestion for the active workflow version.', 409);
    const graph = versions.get(id, version);
    const review = controls.history.latestReview(id, version, runId);
    if (
      graph?.status !== 'active' ||
      !review?.recommendation ||
      review.decision ||
      review.id !== reviewId
    )
      throw new ReviewRequestError('Analyze this run before testing the current suggestion.', 409);

    if (review.recommendation.change.kind === 'request_access')
      throw new ReviewRequestError(
        'Resolve the access requirement before testing a workflow change.',
        409,
      );
    const main = history.get(runId);
    const regression = history.get(regressionRunId);
    if (
      !main ||
      main.workflowId !== id ||
      main.source !== 'native' ||
      main.version !== version ||
      !['succeeded', 'failed', 'blocked'].includes(main.state)
    )
      throw new ReviewRequestError('Select a finished run from this workflow version.', 409);
    if (
      !regression ||
      regression.id === main.id ||
      regression.workflowId !== id ||
      regression.source !== 'native' ||
      regression.version !== version ||
      regression.state !== 'succeeded'
    )
      throw new ReviewRequestError(
        'Choose a different successful run of this version for the regression check.',
        409,
      );
    const { fixture, rubric } = controls.status(graph).settings;
    const prompts = options.snapshot?.();
    const signal = AbortSignal.any([clientSignal, AbortSignal.timeout(180_000)]);
    function forRun(record: NonNullable<ReturnType<typeof history.get>>, input?: string) {
      return {
        baseline: graph!,
        events: history.events(record.id),
        runId: record.id,
        artifacts,
        startedAt: record.startedAt,
        input: input?.trim() || fixture,
      };
    }
    controls.history.record({
      workflow: id,
      version,
      decision: 'review_testing',
      experiment: { reviewId, runId },
    });
    const task = options.resources(graph).then(async (catalog) => {
      const candidate = validateReviewChange(graph, review.recommendation!.change, catalog).graph;
      options.validate(candidate);
      const test = await compareImprovement({
        baseline: graph,
        candidate,
        fixtures: [forRun(main, inputs?.target), forRun(regression, inputs?.regression)],
        configuredFixture: fixture,
        rubric,
        judge,
        executor: options.executor,
        handoffMapper: options.handoffMapper,
        skill: options.skill,
        prompts,
        signal,
      });
      signal.throwIfAborted();
      if (
        versions.head(id) !== version ||
        versions.isArchived(id) ||
        controls.history.latestReview(id, version, runId)?.id !== reviewId ||
        options.snapshot?.().revision !== prompts?.revision ||
        controls.status(graph).settings.rubric !== rubric ||
        controls.status(graph).settings.fixture !== fixture
      )
        throw new ReviewRequestError('The workflow or replay settings changed. Test again.', 409);
      controls.history.record({
        workflow: id,
        version,
        decision: 'review_tested',
        experiment: { reviewId, runId, test },
      });
      return controls.history.latestReview(id, version, runId);
    });
    options.reserve(task);
    return task;
  };
}
