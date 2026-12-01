import { z } from 'zod';
import { handoff } from '../../packages/shared/handoff';
import type { Workflow } from '../../packages/shared/index';
import { EvolutionFailure } from '../evolution-response';
import { stepId } from '../evolution-review-settings';
import type { HandoffPreview } from './recorded';

export const mapHandoff = z
  .object({ kind: z.literal('map_handoff'), from: stepId, to: stepId, handoff })
  .strict();
type MapHandoff = z.infer<typeof mapHandoff>;

export function attachHandoff(graph: Workflow, { from, to, handoff }: MapHandoff) {
  const edge = graph.edges.find(
    (item) => item.from === from && item.to === to && item.when === 'always',
  );
  if (!edge) throw new EvolutionFailure('Choose an existing connection for the handoff.');
  if (JSON.stringify(edge.handoff) === JSON.stringify(handoff))
    throw new EvolutionFailure('The suggestion does not change the handoff.');
  const preview: Omit<MapHandoff, 'kind'> & { sample?: HandoffPreview } = { from, to, handoff };
  return {
    updated: {
      ...graph,
      edges: graph.edges.map((item) => (item === edge ? { ...edge, handoff } : item)),
    },
    preview,
  };
}

export function preserveHandoffs(graph: Workflow, updated: Workflow) {
  const key = (edge: Workflow['edges'][number]) => JSON.stringify(edge);
  const existing = new Set(updated.edges.filter((edge) => edge.handoff).map(key));
  if (graph.edges.some((edge) => edge.handoff && !existing.has(key(edge))))
    throw new EvolutionFailure('Edit the mapped handoff before changing its connection.');
}
