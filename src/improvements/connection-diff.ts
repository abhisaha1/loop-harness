import type { Workflow } from '../../packages/shared/index';

export function connectionDiff(graph: Workflow, updated: Workflow) {
  const key = (edge: Workflow['edges'][number]) => JSON.stringify([edge.from, edge.when, edge.to]);
  const before = new Set(graph.edges.map(key));
  const after = new Set(updated.edges.map(key));
  return {
    addedEdges: updated.edges.filter((edge) => !before.has(key(edge))),
    removedEdges: graph.edges.filter((edge) => !after.has(key(edge))),
    entry: graph.entry === updated.entry ? null : updated.entry,
  };
}
