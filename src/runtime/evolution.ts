import type { Workflow } from '../../packages/shared/index';
import type { openVersions } from '../versions';
import type { openEvolutionHistory } from '../evolution-history';
import { evolveAtBoundary, rollbackRegression } from '../evolution-loop';
import type { Evaluation } from '../evolution';
import type { LearningEvidence, ValidateLearning } from '../evolution-learning';
import { isTextOnlyExperiment } from '../evolution-evaluator';

export type RuntimeEvolution = {
  workflowId: string;
  fixture: string;
  minimumImprovement: number;
  evaluate: (graph: Workflow, fixture: string, signal: AbortSignal) => Promise<Evaluation>;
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
      throw Error('Workflow changed during evaluation');
  }
  try {
    const rows = config.history.list(graph.id);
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
          evidence?: { learningId?: string };
        } | null;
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
    const learning = await config.validateLearning(graph, evidence, signal);
    checkBoundary();
    const origin = { learningId: evidence.learning.id, runId: evidence.runId };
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
      step: learning.step,
      quote: learning.quote,
      reason: learning.reason,
    };
    await evolveAtBoundary(
      {
        ...options,
        evidence: proof,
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
  } catch {
    config.history.record({ workflow: graph.id, version, decision: 'error' });
  }
}
