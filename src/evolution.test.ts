import { it, expect } from 'vitest';
import { workflow } from '../packages/shared/index';
import { evaluateCandidate } from './evolution';
const nodes = ['a', 'b', 'c'].map((id) => ({
  id,
  type: 'agent' as const,
  provider: 'mock' as const,
  instructions: id,
}));
const current = workflow.parse({
  id: 'w',
  goal: 'quality',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'a',
  nodes,
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ],
});
const proposal = {
  baseVersion: 'v1',
  rationale: 'add check',
  entry: 'a',
  nodes: [...nodes, { id: 'd', type: 'agent', provider: 'mock', instructions: 'check' }],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'c', to: 'd' },
  ],
};
it('evaluates a fourth job on the same fixture without mutating baseline', async () => {
  const result = await evaluateCandidate(current, 'v1', proposal, 'fixture', async (g, f) => {
    expect(g.status).toBe('draft');
    expect(f).toBe('fixture');
    return { score: g.nodes.length, passed: true };
  });
  expect(result.accepted).toBe(true);
  expect(result.candidate.nodes).toHaveLength(4);
  expect(current.nodes).toHaveLength(3);
});
it('rejects inferior or regressing candidates and stale proposals', async () => {
  expect(
    (
      await evaluateCandidate(current, 'v1', proposal, 'f', async (g) => ({
        score: -g.nodes.length,
        passed: true,
      }))
    ).accepted,
  ).toBe(false);
  expect(
    (
      await evaluateCandidate(current, 'v1', proposal, 'f', async (g) => ({
        score: g.nodes.length,
        passed: g.nodes.length === 3,
      }))
    ).accepted,
  ).toBe(false);
  await expect(
    evaluateCandidate(current, 'v2', proposal, 'f', async () => ({ score: 1, passed: true })),
  ).rejects.toThrow('Stale');
});
