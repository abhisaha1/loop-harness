import { canReviewMoveAction } from '../connectors/review-catalog';
import { z } from 'zod';
import type { Workflow } from '../../packages/shared/index';
import { EvolutionFailure } from '../evolution-response';

const existing = z.string().trim().min(1).max(128);
const newId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
const instructions = z.string().trim().min(1).max(4500);

export const moveStep = z
  .object({
    kind: z.literal('move_step'),
    step: existing,
    before: existing,
  })
  .strict();

export const splitStep = z
  .object({
    kind: z.literal('split_step'),
    step: existing,
    firstStep: newId,
    firstInstructions: instructions,
    remainingInstructions: instructions,
  })
  .strict();

export const changeHandoff = z
  .object({
    kind: z.literal('change_handoff'),
    step: existing,
    from: existing,
    instructions: instructions.optional(),
  })
  .strict();

export const reviseSkill = z
  .object({
    kind: z.literal('revise_skill'),
    step: existing,
    mode: z.enum(['append', 'replace']),
    instructions,
  })
  .strict();

type Links = Pick<Workflow, 'entry' | 'edges'>;

export function insertStep(graph: Workflow, node: string, before?: string, after?: string): Links {
  if (Boolean(before) === Boolean(after))
    throw new EvolutionFailure('Specify exactly one insertion point before or after a step.');
  if (!graph.nodes.some((item) => item.id === (before ?? after)))
    throw new EvolutionFailure('The insertion point does not exist.');
  if (before)
    return {
      entry: before === graph.entry ? node : graph.entry,
      edges: [
        ...graph.edges.map((edge) => (edge.to === before ? { ...edge, to: node } : edge)),
        { from: node, to: before, when: 'always' },
      ],
    };
  const outgoing = graph.edges.filter((edge) => edge.from === after);
  if (!after || outgoing.length > 1 || outgoing.some((edge) => edge.when !== 'always'))
    throw new EvolutionFailure('Insert the new step after a step without a conditional branch.');
  return {
    entry: graph.entry,
    edges: [
      ...graph.edges.filter((edge) => edge.from !== after),
      { from: after, to: node, when: 'always' },
      ...outgoing.map((edge) => ({ ...edge, from: node })),
    ],
  };
}

export function detachStep(graph: Workflow, id: string): Workflow {
  const incoming = graph.edges.filter((edge) => edge.to === id);
  const outgoing = graph.edges.filter((edge) => edge.from === id);
  if (outgoing.length > 1 || outgoing.some((edge) => edge.when !== 'always' || edge.to === id))
    throw new EvolutionFailure(
      'This step cannot be moved or removed with a simple connection change.',
    );
  const next = outgoing[0]?.to;
  if (!next && (graph.entry === id || incoming.some((edge) => edge.when !== 'always')))
    throw new EvolutionFailure(
      'Removing this step would leave an entry or branch without a destination.',
    );
  return {
    ...graph,
    entry: next && graph.entry === id ? next : graph.entry,
    nodes: graph.nodes.filter((node) => node.id !== id),
    edges: [
      ...graph.edges.filter((edge) => edge.from !== id && edge.to !== id),
      ...(next ? incoming.map((edge) => ({ ...edge, to: next })) : []),
    ],
  };
}

export function reorderStep(graph: Workflow, change: z.infer<typeof moveStep>) {
  const item = graph.nodes.find((node) => node.id === change.step);
  if (
    !item ||
    item.type === 'condition' ||
    (item.type === 'action' && !canReviewMoveAction(item.action)) ||
    change.step === change.before ||
    graph.edges.some((edge) => edge.from === change.step && edge.to === change.before)
  )
    throw new EvolutionFailure(
      'Choose a linear step without external writes and a different position in the workflow.',
    );
  if (
    graph.edges.some(
      (edge) => edge.when !== 'always' && [change.step, change.before].includes(edge.to),
    )
  )
    throw new EvolutionFailure(
      'Moving a step across a conditional entry requires a separate workflow edit.',
    );
  const remaining = detachStep(graph, change.step);
  return {
    ...insertStep(remaining, change.step, change.before),
    nodes: graph.nodes,
  };
}
