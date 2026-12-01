import { z } from 'zod';
import { actionInputs } from '../../packages/shared/action-input';
import type { Workflow } from '../../packages/shared/index';
import type { ActionNode } from '../engine';
import { EvolutionFailure } from '../evolution-response';

const editable = {
  google_report: {
    fields: ['requireFresh'],
    patch: actionInputs.google_report.pick({ requireFresh: true }).partial().strict(),
  },
  search_opportunity: {
    fields: ['minImpressions', 'maxCtr', 'maxPosition'],
    patch: actionInputs.search_opportunity
      .pick({ minImpressions: true, maxCtr: true, maxPosition: true })
      .partial()
      .strict(),
  },
} as const;

export const reviewActionChange = z
  .object({
    kind: z.literal('configure_action'),
    step: z.string().trim().min(1).max(128),
    input: z.record(z.union([z.number(), z.boolean(), z.string().max(120)])),
  })
  .strict();

function specification(action: ActionNode['action']) {
  return Object.hasOwn(editable, action) ? editable[action as keyof typeof editable] : undefined;
}

export function reviewAction(node: ActionNode) {
  const spec = specification(node.action);
  const input = actionInputs[node.action].safeParse(node.input);
  return {
    id: node.id,
    type: node.type,
    action: node.action,
    ...(spec &&
      input.success && {
        editableInputs: Object.fromEntries(
          spec.fields.map((field) => [field, (input.data as Record<string, unknown>)[field]]),
        ),
      }),
  };
}

export function configureReviewAction(
  graph: Workflow,
  node: ActionNode,
  change: z.infer<typeof reviewActionChange>,
) {
  const spec = specification(node.action);
  if (!spec) throw new EvolutionFailure('This connector has no editable inputs for improvement.');
  const patch = spec.patch.safeParse(change.input);
  if (!patch.success)
    throw new EvolutionFailure('Change only the listed editable inputs for this connector.');
  const current = actionInputs[node.action].safeParse(node.input);
  if (!current.success) throw new EvolutionFailure('The current connector inputs are invalid.');
  const previous = current.data as Record<string, unknown>;
  const settings = Object.entries(patch.data).flatMap(([label, suggestedValue]) => {
    const currentValue = previous[label];
    return currentValue === suggestedValue
      ? []
      : [
          {
            label,
            currentValue: String(currentValue),
            suggestedValue: String(suggestedValue),
          },
        ];
  });
  if (!settings.length) throw new EvolutionFailure('The suggested connector inputs are unchanged.');
  if (
    node.action === 'google_report' &&
    (patch.data as { requireFresh?: boolean }).requireFresh === false
  ) {
    const edge = graph.edges.find((item) => item.from === node.id && item.when === 'always');
    const condition = graph.nodes.find((item) => item.id === edge?.to);
    if (
      condition?.type !== 'condition' ||
      condition.predicate.field !== 'success' ||
      condition.predicate.operator !== 'eq' ||
      typeof condition.predicate.value !== 'boolean' ||
      !['true', 'false'].every((branch) =>
        graph.edges.some((item) => item.from === condition.id && item.when === branch),
      )
    )
      throw new EvolutionFailure(
        'Route fresh and stale data through an existing success condition before changing the freshness requirement.',
      );
  }
  return {
    node: { ...node, input: { ...node.input, ...patch.data } },
    preview: { step: node.id, action: node.action, settings },
  };
}

export type ConnectorChangePreview = ReturnType<typeof configureReviewAction>['preview'];
