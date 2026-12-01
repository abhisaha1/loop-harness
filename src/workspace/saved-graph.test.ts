import { expect, test } from 'vitest';
import { workflow } from '../../packages/shared/index';
import { savedGraphToNodes } from './saved-graph';

const agent = (id: string) => ({ id, type: 'agent', provider: 'mock', instructions: id });
const base = {
  id: 'editor',
  goal: 'Find recent sources',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
};

test('lays out a previously saved entry inserted by Evolution before the original steps', () => {
  const graph = workflow.parse({
    ...base,
    entry: 'discover',
    nodes: [agent('research'), agent('synthesize'), agent('discover')],
    edges: [
      { from: 'research', to: 'synthesize' },
      { from: 'discover', to: 'research' },
    ],
  });
  const canvas = savedGraphToNodes(graph);
  expect(canvas.map(({ id, position }) => [id, position.y])).toEqual([
    ['discover', 0],
    ['research', 145],
    ['synthesize', 290],
  ]);
  expect(graph.nodes.map(({ id }) => id)).toEqual(['research', 'synthesize', 'discover']);
});

test('lays out branches and loop edges without placing a step twice', () => {
  const graph = workflow.parse({
    ...base,
    entry: 'condition',
    nodes: [
      agent('no'),
      agent('yes'),
      {
        id: 'condition',
        type: 'condition',
        predicate: { field: 'success', operator: 'eq', value: true },
      },
    ],
    edges: [
      { from: 'condition', to: 'yes', when: 'true' },
      { from: 'condition', to: 'no', when: 'false' },
      { from: 'yes', to: 'condition' },
    ],
  });
  expect(savedGraphToNodes(graph).map(({ id }) => id)).toEqual(['condition', 'yes', 'no']);
});
