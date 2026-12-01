import { z } from 'zod';
import { actionInputs } from '../../packages/shared/action-input';
import type { ActionNode } from '../engine';
import { EvolutionFailure } from '../evolution-response';

const actions = {
  google_report: {
    label: 'Google reports',
    replay: 'recorded',
    effect: 'read',
    fields: 'domain, lagDays, requireFresh',
  },
  search_opportunity: {
    label: 'Search opportunity',
    replay: 'local',
    effect: 'local',
    fields: 'source, minImpressions, maxCtr, maxPosition',
  },
  record_note: { label: 'Record note', replay: 'local', effect: 'local', fields: 'text' },
  write_artifact: {
    label: 'Write artifact',
    replay: 'local',
    effect: 'local',
    fields: 'name, value',
  },
  newsroom_run: { label: 'Run Newsroom', replay: 'none', effect: 'external write', fields: 'mode' },
} as const satisfies Record<
  ActionNode['action'],
  { label: string; effect: string; fields: string; replay: 'recorded' | 'local' | 'none' }
>;

export type ReviewAction = {
  id: ActionNode['action'];
  available: boolean;
} & (typeof actions)[keyof typeof actions];

export function listReviewActions(
  available: Partial<Record<ActionNode['action'], boolean>>,
): ReviewAction[] {
  return (Object.keys(actions) as ActionNode['action'][]).map((id) => ({
    id,
    ...actions[id],
    available: Boolean(available[id]),
  }));
}

export function canReviewMoveAction(action: ActionNode['action']) {
  return actions[action].effect !== 'external write';
}

export function hasActionReplay(action: ActionNode['action']) {
  return actions[action].replay !== 'none';
}

const action = z.enum(Object.keys(actions) as [ActionNode['action'], ...ActionNode['action'][]]);
const step = z.string().trim().min(1).max(128);

export const switchAction = z
  .object({
    kind: z.literal('switch_action'),
    step,
    action,
    input: z.record(z.unknown()),
  })
  .strict();

export const addAction = z
  .object({
    kind: z.literal('add_action'),
    step: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
    before: step.optional(),
    after: step.optional(),
    action,
    input: z.record(z.unknown()),
  })
  .strict();

export const requestAccess = z
  .object({
    kind: z.literal('request_access'),
    resource: z.enum(['integration', 'credential', 'capability', 'external_write']),
    id: step,
  })
  .strict();

export function reviewConnector(
  catalog: ReviewAction[],
  change: z.infer<typeof switchAction> | z.infer<typeof addAction>,
): ActionNode {
  const descriptor = catalog.find((item) => item.id === change.action);
  if (!descriptor?.available)
    throw new EvolutionFailure(
      'The connector must be configured before proposing it as a workflow action.',
    );
  if (!canReviewMoveAction(descriptor.id))
    throw new EvolutionFailure('External writes require separate operator authorization.');
  const input = actionInputs[descriptor.id].strict().safeParse(change.input);
  if (!input.success)
    throw new EvolutionFailure('Provide valid inputs for the selected connector.');
  return { id: change.step, type: 'action', action: descriptor.id, input: input.data };
}
