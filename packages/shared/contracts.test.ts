import { test, expect } from 'vitest';
import { workflow, applyProposal } from './index';
const w = {
  id: 'w',
  goal: 'read',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'draft',
  schedule: { type: 'manual' },
  entry: 'a',
  nodes: [{ id: 'a', type: 'agent', instructions: 'read', provider: 'mock' }],
  edges: [],
};
test('valid draft and invalid references', () => {
  expect(workflow.safeParse(w).success).toBe(true);
  expect(workflow.safeParse({ ...w, entry: 'missing' }).success).toBe(false);
});
test('reports each unreachable step with its node index', () => {
  const parsed = workflow.safeParse({
    ...w,
    nodes: [...w.nodes, { id: 'orphan', type: 'agent', instructions: 'x', provider: 'mock' }],
  });
  expect(parsed.success).toBe(false);
  if (!parsed.success)
    expect(parsed.error.issues[0]).toMatchObject({
      message: 'Unreachable node',
      path: ['nodes', 1],
    });
});
test('agent cannot replace goal', () => {
  expect(() =>
    applyProposal(workflow.parse(w), {
      baseVersion: 'v',
      rationale: 'change',
      nodes: w.nodes,
      edges: [],
      entry: 'a',
      goal: 'other',
    }),
  ).toThrow();
});
