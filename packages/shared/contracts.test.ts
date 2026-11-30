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
