import type { Edge } from '@xyflow/react';
import type { Handoff, Workflow } from '../../packages/shared/index';

export function edgeHandoff(edge: Edge) {
  return edge.data?.handoff as Handoff | undefined;
}

export function savedGraphToEdges(graph: Workflow): Edge[] {
  return graph.edges.map((edge, i) => ({
    id: String(i),
    source: edge.from,
    sourceHandle: 'source-right',
    target: edge.to,
    targetHandle: 'target-left',
    label: edge.when === 'always' ? undefined : edge.when,
    ...(edge.handoff && { data: { handoff: edge.handoff } }),
  }));
}

export function serializeEdge(edge: Edge): Workflow['edges'][number] {
  return {
    from: edge.source,
    to: edge.target,
    when: edge.label === 'true' ? 'true' : edge.label === 'false' ? 'false' : 'always',
    handoff: edgeHandoff(edge),
  };
}
