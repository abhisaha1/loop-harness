import { z } from 'zod';
import { id, text } from './primitives';
import { node, edge } from './nodes';
import { workflow } from './workflow';
export const mutationProposal = z
  .object({
    baseVersion: id,
    rationale: text,
    nodes: z.array(node).min(1).max(32),
    edges: z.array(edge).max(64),
    entry: id,
  })
  .strict();
export function applyProposal(current: z.infer<typeof workflow>, proposal: unknown) {
  const p = mutationProposal.parse(proposal);
  return workflow.parse({ ...current, nodes: p.nodes, edges: p.edges, entry: p.entry });
}
