import { applyProposal, mutationProposal, workflow, type Workflow } from '../packages/shared/index';
export type Evaluation = { score: number; passed: boolean };
export type Evaluator = (graph: Workflow, fixture: string) => Promise<Evaluation>;
export async function evaluateCandidate(
  current: Workflow,
  version: string,
  raw: unknown,
  fixture: string,
  evaluate: Evaluator,
) {
  const baseline = workflow.parse(current),
    proposal = mutationProposal.parse(raw);
  if (proposal.baseVersion !== version) throw new Error('Stale proposal');
  const candidate = applyProposal(baseline, proposal);
  // The evaluator must be trusted and isolated; this function grants no action capabilities.
  const before = await evaluate(workflow.parse({ ...baseline, status: 'draft' }), fixture);
  const after = await evaluate(workflow.parse({ ...candidate, status: 'draft' }), fixture);
  if (!Number.isFinite(before.score) || !Number.isFinite(after.score))
    throw new Error('Invalid evaluation score');
  const improved =
    baseline.metric.direction === 'maximize'
      ? after.score > before.score
      : after.score < before.score;
  const accepted = before.passed && after.passed && improved;
  return {
    baseVersion: version,
    candidate: workflow.parse({ ...candidate, status: 'draft' }),
    before,
    after,
    accepted,
    reason: accepted ? 'improved' : 'no_improvement_or_regression',
  };
}
