import { edgeHandoff } from './handoff-edge';
import { addEdge, type Connection, type Edge } from '@xyflow/react';
import { createId } from './create-id';
type Handles = Partial<Pick<Connection, 'sourceHandle' | 'targetHandle'>>;

export function connectWorkflowSteps(
  edges: Edge[],
  source: string,
  target: string,
  conditional: boolean,
  handles: Handles = {},
) {
  const outgoing = edges.filter((edge) => edge.source === source);
  if (!conditional) {
    if (outgoing.length) return edges;
    return addEdge({ id: createId(), source, target, ...sideHandles(handles) }, edges);
  }
  const branches = outgoing.map((edge) => edge.label);
  const branch = !branches.includes('true') ? 'true' : !branches.includes('false') ? 'false' : null;
  return branch
    ? addEdge({ id: createId(), source, target, ...sideHandles(handles), label: branch }, edges)
    : edges;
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
    return branch
      ? addEdge({ id: createId(), source, target, ...sideHandles(), label: branch }, edges)
      : edges;
  }
  const previous = outgoing[0];
  if (!previous) return addEdge({ id: createId(), source, target, ...sideHandles() }, edges);
  if (edgeHandoff(previous)) return edges;
  const redirected = edges.map((edge) =>
    edge.id === previous.id ? { ...edge, target, targetHandle: 'target-left' } : edge,
  );
  return addEdge(
    { id: createId(), source: target, target: previous.target, ...sideHandles() },
    redirected,
  );
}

function sideHandles(handles: Handles = {}) {
  return {
    sourceHandle: handles.sourceHandle ?? 'source-right',
    targetHandle: handles.targetHandle ?? 'target-left',
  };
}
