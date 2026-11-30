import type { Workflow } from '../../packages/shared/index';
import type { openVersions } from '../versions';
import type { openEvolutionHistory } from '../evolution-history';
import { evolveAtBoundary, rollbackRegression } from '../evolution-loop';
import type { Evaluator } from '../evolution';

export type RuntimeEvolution = {
  workflowId: string;
  fixture: string;
  minimumImprovement: number;
  evaluate: Evaluator;
  propose: (graph: Workflow, version: string, evidence: string) => Promise<unknown>;
  history: ReturnType<typeof openEvolutionHistory>;
};

export async function evolveCompletedRun(
  config: RuntimeEvolution,
  versions: ReturnType<typeof openVersions>,
  graph: Workflow,
  version: string,
  validate: (graph: Workflow) => void,
) {
  if (graph.id !== config.workflowId || versions.head(graph.id) !== version) return;
  if (graph.schedule.type === 'continuous' || graph.nodes.some((n) =>
    n.type !== 'agent' || n.provider !== 'opencode' || n.skill || n.artifactName)) return;
  const rows = config.history.list(graph.id);
  if (rows.length >= 20 || rows.slice(0, 3).filter((r) => r.decision === 'rejected' || r.decision === 'error').length === 3) return;
  const options = {
    versions,
    atomic: true,
    validate,
    evaluate: config.evaluate,
    minimumImprovement: config.minimumImprovement,
    record: config.history.record,
    propose: (g: Workflow, v: string, fixture: string) =>
      config.propose(g, v, JSON.stringify({ fixture, previousExperiments: rows.slice(0, 3) })),
  };
  try {
    const promotion = rows.find((r) => r.decision === 'promoted' && r.promoted === version);
    if (promotion && await rollbackRegression(options, graph.id, version, String(promotion.version), config.fixture)) return;
    await evolveAtBoundary(options, graph.id, config.fixture, version);
  } catch {
    config.history.record({ workflow: graph.id, version, decision: 'error' });
  }
}
