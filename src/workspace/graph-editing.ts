import { addEdge, type Edge } from '@xyflow/react';
import { createId } from './create-id';

export function connectWorkflowSteps(
  edges: Edge[],
  source: string,
  target: string,
  conditional: boolean,
) {
  const outgoing = edges.filter((edge) => edge.source === source);
  if (!conditional) {
    if (outgoing.length) return edges;
    return addEdge({ id: createId(), source, target }, edges);
  }
  const branches = outgoing.map((edge) => edge.label);
  const branch = !branches.includes('true') ? 'true' : !branches.includes('false') ? 'false' : null;
  return branch ? addEdge({ id: createId(), source, target, label: branch }, edges) : edges;
}

export function insertWorkflowStep(
  edges: Edge[],
  source: string,
  target: string,
  conditional: boolean,
) {
  const outgoing = edges.filter((edge) => edge.source === source);
  if (conditional) {
    const branches = outgoing.map((edge) => edge.label);
    const branch = !branches.includes('true')
      ? 'true'
      : !branches.includes('false')
        ? 'false'
        : null;
    return branch ? addEdge({ id: createId(), source, target, label: branch }, edges) : edges;
  }
  const previous = outgoing[0];
  if (!previous) return addEdge({ id: createId(), source, target }, edges);
  const redirected = edges.map((edge) => (edge.id === previous.id ? { ...edge, target } : edge));
  return addEdge({ id: createId(), source: target, target: previous.target }, redirected);
}
