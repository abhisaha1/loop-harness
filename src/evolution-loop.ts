import type { Workflow } from '../packages/shared/index';
import { evaluateCandidate, type Evaluator } from './evolution';
import type { EvolutionEvent } from './evolution-history';
import type { openVersions } from './versions';

type Versions = ReturnType<typeof openVersions>;
type Options = {
  versions: Versions;
  evaluate: Evaluator;
  propose: (graph: Workflow, version: string, fixture: string) => Promise<unknown>;
  validate: (graph: Workflow) => void;
  record: (event: EvolutionEvent) => void;
  evidence?: {
    learningId: string;
    runId: string;
    source: string;
    learningCheckVersion: number;
    step: string;
    quote: string;
    reason: string;
  };
  minimumImprovement: number;
  atomic?: boolean;
};

// Invoke only at a completed iteration boundary, under the runtime's agent slot.
// The injected evaluator must use isolated state and no external write tools.
export async function evolveAtBoundary(
  options: Options,
  id: string,
  fixture: string,
  expected: string,
) {
  const { versions, evaluate, propose, validate, record, minimumImprovement } = options;
  if (!Number.isFinite(minimumImprovement) || minimumImprovement < 0)
    throw new Error('Invalid improvement threshold');
  const current = versions.get(id, expected);
  if (!current || current.status !== 'active' || versions.head(id) !== expected)
    throw new Error('Stale or inactive workflow');
  const raw = await propose(current, expected, fixture);
  const comparison = await evaluateCandidate(current, expected, raw, fixture, async (graph, f) => {
    // Initial scope: agent-only experiments. No connector actions or timers.
    if (graph.nodes.some((node) => node.type !== 'agent' || node.provider === 'codex'))
      throw new Error('Experiment requires isolated text-only agents');
    validate(graph);
    return evaluate(graph, f);
  });
  const experiment = { ...comparison, evidence: options.evidence };
  const improvement =
    current.metric.direction === 'maximize'
      ? experiment.after.score - experiment.before.score
      : experiment.before.score - experiment.after.score;
  if (!experiment.accepted || improvement < minimumImprovement) {
    record({ workflow: id, version: expected, decision: 'rejected', experiment });
    return;
  }
  const candidate: Workflow = { ...experiment.candidate, status: 'active' };
  validate(candidate);
  const event = { workflow: id, version: expected, decision: 'promoted', experiment };
  if (options.atomic) return versions.commitEvolution(candidate, expected, event);
  const promoted = versions.activate(candidate, expected, true);
  record({ ...event, promoted });
  return promoted;
}

export async function rollbackRegression(
  options: Options,
  id: string,
  expected: string,
  previous: string,
  fixture: string,
) {
  const { versions, evaluate, validate, record } = options;
  const current = versions.get(id, expected);
  const baseline = versions.get(id, previous);
  if (!current || !baseline || versions.head(id) !== expected)
    throw new Error('Stale or unknown version');
  if (current.status !== 'active' || baseline.status !== 'active')
    throw new Error('Expected active versions');
  for (const graph of [current, baseline]) {
    if (graph.nodes.some((node) => node.type !== 'agent' || node.provider === 'codex'))
      throw new Error('Experiment requires isolated text-only agents');
    validate(graph);
  }
  const before = await evaluate({ ...baseline, status: 'draft' }, fixture);
  const after = await evaluate({ ...current, status: 'draft' }, fixture);
  if (!Number.isFinite(before.score) || !Number.isFinite(after.score))
    throw new Error('Invalid evaluation score');
  const regressed =
    current.metric.direction === 'maximize'
      ? after.score < before.score
      : after.score > before.score;
  if (!before.passed || (after.passed && !regressed)) return;
  const event = {
    workflow: id,
    version: expected,
    decision: 'rolled_back',
    experiment: {
      baseVersion: previous,
      candidate: current,
      before,
      after,
      accepted: false,
      reason: 'regression',
    },
  };
  if (options.atomic) return versions.commitEvolution(baseline, expected, event);
  const promoted = versions.rollback(id, previous, expected, true);
  record({ ...event, promoted });
  return promoted;
}
