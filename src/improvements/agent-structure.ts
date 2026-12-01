import { z } from 'zod';
import type { Workflow } from '../../packages/shared/index';
import type { AgentNode } from '../engine';
import { EvolutionFailure } from '../evolution-response';
import { reviewInstructions as instructions, stepId } from '../evolution-review-settings';
import {
  reviewResourceFields,
  reviewResourceSettings,
  validateReviewResources,
  type ReviewResources,
} from '../evolution-review-resources';
import { redactInput } from '../redact-input';
import { insertStep, type splitStep } from './graph-changes';

export const addAgent = z
  .object({
    kind: z.literal('add_step'),
    step: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
    after: stepId.optional(),
    before: stepId.optional(),
    downstreamInstructions: instructions.optional(),
    ...reviewResourceFields,
    instructions,
  })
  .strict();

export function insertAgent(
  graph: Workflow,
  change: z.infer<typeof addAgent>,
  resources: ReviewResources,
) {
  if (graph.nodes.some((node) => node.id === change.step))
    throw new EvolutionFailure('The suggested new step already exists.');
  const { step, before, after, instructions, skill, capabilities, downstreamInstructions } = change;
  const added = {
    id: step,
    type: 'agent' as const,
    provider: 'opencode' as const,
    instructions,
    ...(skill && { skill }),
    ...(capabilities && { capabilities }),
  };
  validateReviewResources(added, resources);
  const settings = reviewResourceSettings(undefined, added, resources);
  const previews = settings.length
    ? [
        {
          step,
          settings,
          instructions: null as string | null,
          currentInstructions: null as string | null,
        },
      ]
    : [];
  let nodes = graph.nodes;
  if (downstreamInstructions) {
    const downstream = nodes.find((node) => node.id === before);
    if (downstream?.type !== 'agent')
      throw new EvolutionFailure('Use downstream instructions when inserting before an agent.');
    if (downstream.instructions.trim() !== downstreamInstructions) {
      previews.push({
        step: downstream.id,
        settings: [],
        currentInstructions: redactInput(downstream.instructions),
        instructions: redactInput(downstreamInstructions),
      });
      nodes = nodes.map((node) =>
        node.id === downstream.id ? { ...downstream, instructions: downstreamInstructions } : node,
      );
    }
  }
  return {
    updated: { ...graph, ...insertStep(graph, step, before, after), nodes: [...nodes, added] },
    previews: previews.length ? previews : undefined,
  };
}

export function splitAgent(graph: Workflow, target: AgentNode, change: z.infer<typeof splitStep>) {
  if (graph.nodes.some((node) => node.id === change.firstStep))
    throw new EvolutionFailure('The first step needs a new, unique ID.');
  const first: AgentNode = {
    id: change.firstStep,
    type: 'agent',
    provider: target.provider,
    instructions: change.firstInstructions,
    ...(target.handoffFrom && { handoffFrom: target.handoffFrom }),
  };
  const last = { ...target, instructions: change.remainingInstructions, handoffFrom: first.id };
  return {
    updated: {
      ...graph,
      ...insertStep(graph, first.id, target.id),
      nodes: [...graph.nodes.map((node) => (node.id === target.id ? last : node)), first],
    },
    previews: [
      {
        step: first.id,
        settings: [],
        currentInstructions: null,
        instructions: redactInput(first.instructions),
      },
      {
        step: target.id,
        settings: [],
        currentInstructions: redactInput(target.instructions),
        instructions: redactInput(last.instructions),
      },
    ],
  };
}
