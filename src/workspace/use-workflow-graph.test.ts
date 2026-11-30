import { expect, test } from 'vitest';
import type { Edge } from '@xyflow/react';
import { newJob } from './saved-graph';
import { useWorkflowGraph } from './use-workflow-graph';

test('does not add an isolated step after a condition with both branches connected', () => {
  let nodes = [newJob('condition', 0)];
  const condition = nodes[0];
  let edges: Edge[] = [
    { id: 'true', source: condition.id, target: 'yes', label: 'true' },
    { id: 'false', source: condition.id, target: 'no', label: 'false' },
  ];
  let message = '';
  const graph = useWorkflowGraph({
    nodes,
    edges,
    selected: condition.id,
    setNodes: (update) => {
      nodes = typeof update === 'function' ? update(nodes) : update;
    },
    setInstructions: () => {},
    setEdges: (update) => {
      edges = typeof update === 'function' ? update(edges) : update;
    },
    setSelected: () => {},
    setInspect: () => {},
    setMessage: (next) => {
      message = typeof next === 'function' ? next(message) : next;
    },
  });
  graph.add('agent');
  expect(nodes).toHaveLength(1);
  expect(edges).toHaveLength(2);
  expect(message).toContain('already has true and false branches');
});
