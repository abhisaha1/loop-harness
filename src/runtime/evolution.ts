import type { Workflow } from '../../packages/shared/index';
import type { openVersions } from '../versions';
import type { openEvolutionHistory } from '../evolution-history';
import { evolveAtBoundary, rollbackRegression } from '../evolution-loop';
import type { Evaluation } from '../evolution';
import {
  learningCheckVersion,
  type LearningEvidence,
  type ValidateLearning,
} from '../evolution-learning';
import { isTextOnlyExperiment, type FixtureReplay } from '../evolution-evaluator';
import { EvolutionFailure } from '../evolution-response';

export type RuntimeEvolution = {
  workflowId: string;
  fixture: string;
  minimumImprovement: number;
  evaluate: (
    graph: Workflow,
    fixture: string,
    signal: AbortSignal,
    replay?: FixtureReplay,
  ) => Promise<Evaluation>;
  replay: (graph: Workflow, fixture: string, signal: AbortSignal) => Promise<FixtureReplay>;
  propose: (
    graph: Workflow,
    version: string,
    evidence: string,
    signal: AbortSignal,
  ) => Promise<unknown>;
  history: ReturnType<typeof openEvolutionHistory>;
  validateLearning: ValidateLearning;
  isCurrent: () => boolean;
};

export async function evolveCompletedRun(
  config: RuntimeEvolution,
  versions: ReturnType<typeof openVersions>,
  graph: Workflow,
  version: string,
  validate: (graph: Workflow) => void,
  mayContinue: () => boolean,
  evidence: LearningEvidence | undefined,
) {
  if (
    graph.id !== config.workflowId ||
    versions.head(graph.id) !== version ||
    graph.schedule.type === 'continuous' ||
    !isTextOnlyExperiment(graph) ||
    !mayContinue() ||
    !config.isCurrent()
  )
    return;
  const signal = AbortSignal.timeout(180_000);
  function checkBoundary() {
    signal.throwIfAborted();
    if (!mayContinue() || !config.isCurrent() || versions.head(graph.id) !== version)
      throw new EvolutionFailure('The workflow or evolution settings changed during evaluation.');
  }
  let phase = 'Preparing evolution';
  try {
    const rows = config.history.listExperiments(graph.id);
    if (
      rows.length >= 20 ||
      rows.slice(0, 3).filter((row) => row.decision === 'rejected' || row.decision === 'error')
        .length === 3
    )
      return;
    if (!evidence) return;
    if (
      rows.some((row) => {
        const experiment = JSON.parse(String(row.payload)) as {
          evidence?: { learningId?: string; learningCheckVersion?: number };
        } | null;
        if (
          row.decision === 'learning_unverified' &&
          experiment?.evidence?.learningCheckVersion !== learningCheckVersion
        )
          return false;
        return experiment?.evidence?.learningId === evidence.learning.id;
      })
    )
      return;
    const previousExperiments = rows
      .slice(0, 3)
      .map(({ version, decision, promoted }) => ({ version, decision, promoted }));
    const options = {
      versions,
      atomic: true,
      validate(candidate: Workflow) {
        checkBoundary();
        validate(candidate);
      },
      async evaluate(candidate: Workflow, fixture: string) {
        checkBoundary();
        const result = await config.evaluate(candidate, fixture, signal);
        checkBoundary();
        return result;
      },
      minimumImprovement: config.minimumImprovement,
      record: config.history.record,
      propose: (g: Workflow, v: string, fixture: string) =>
        config.propose(g, v, JSON.stringify({ fixture, previousExperiments }), signal),
    };
    const promotion = rows.find((row) => row.decision === 'promoted' && row.promoted === version);
    phase = 'Checking a previous promotion';
    if (
      promotion &&
      (await rollbackRegression(
        options,
        graph.id,
        version,
        String(promotion.version),
        config.fixture,
      ))
    )
      return;
    checkBoundary();
    phase = 'Replaying the current workflow';
    const baseline = await config.replay(graph, config.fixture, signal);
    checkBoundary();
    phase = 'Checking the learning';
    const learning = await config.validateLearning(
      graph,
      {
        ...evidence,
        replay: { input: config.fixture, outputs: baseline.outputs },
      },
      signal,
    );
    checkBoundary();
    const origin = {
      learningId: evidence.learning.id,
      runId: evidence.runId,
      learningCheckVersion,
    };
    if (!learning.supported) {
      config.history.record({
        workflow: graph.id,
        version,
        decision: 'learning_unverified',
        experiment: { evidence: origin, reason: learning.reason },
      });
      return;
    }
    const proof = {
      ...origin,
      source: learning.source,
      step: learning.step,
      quote: learning.quote,
      reason: learning.reason,
    };
    let cachedBaseline: FixtureReplay | undefined = baseline;
    phase = 'Proposing a workflow change';
    await evolveAtBoundary(
      {
        ...options,
        evidence: proof,
        async evaluate(candidate, fixture) {
          phase = cachedBaseline ? 'Scoring the current workflow' : 'Evaluating the candidate';
          checkBoundary();
          const replay = cachedBaseline;
          cachedBaseline = undefined;
          const result = await config.evaluate(candidate, fixture, signal, replay);
          checkBoundary();
          return result;
        },
        propose: (g, v, fixture) =>
          config.propose(
            g,
            v,
            JSON.stringify({
              validatedLearning: evidence.learning,
              proof,
              fixture,
              previousExperiments,
            }),
            signal,
          ),
      },
      graph.id,
      config.fixture,
      version,
    );
  } catch (error) {
    const reason = signal.aborted
      ? 'The experiment reached its three-minute deadline.'
      : error instanceof EvolutionFailure
        ? error.message
        : 'An unexpected error stopped the experiment.';
    config.history.record({
      workflow: graph.id,
      version,
      decision: 'error',
      experiment: { phase, reason, runId: evidence?.runId },
    });
  }
}
