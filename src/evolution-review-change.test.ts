import { expect, test } from 'vitest';
import { workflow } from '../packages/shared/index';
import { validateReviewChange } from './evolution-review-change';

const graph = workflow.parse({
  id: 'w',
  goal: 'Summarize research',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'research',
  nodes: [
    { id: 'research', type: 'agent', provider: 'opencode', instructions: 'Research' },
    { id: 'duplicate', type: 'agent', provider: 'opencode', instructions: 'Repeat the review' },
    {
      id: 'summary',
      type: 'agent',
      provider: 'opencode',
      instructions: 'Summarize',
      artifactName: 'result.json',
    },
  ],
  edges: [
    { from: 'research', to: 'duplicate' },
    { from: 'duplicate', to: 'summary' },
  ],
});

test('removing a redundant agent reconnects the remaining steps and preserves the artifact', () => {
  const update = validateReviewChange(graph, { kind: 'delete_step', step: 'duplicate' });
  expect(update.graph.nodes.map((node) => node.id)).toEqual(['research', 'summary']);
  expect(update.preview.removedEdges).toEqual(graph.edges);
  expect(update.preview.addedEdges).toEqual([{ from: 'research', to: 'summary', when: 'always' }]);
  expect(update.graph.nodes[1]).toEqual(graph.nodes[2]);
});

test('rejects deleting an artifact-producing step', () => {
  expect(() => validateReviewChange(graph, { kind: 'delete_step', step: 'summary' })).toThrow(
    'remove a declared workflow artifact',
  );
});
