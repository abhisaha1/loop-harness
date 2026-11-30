export type WorkflowId = string;
export type Health = { status: 'ok' };

import { z } from 'zod';
const id = z.string().min(1).max(128);
const text = z.string().min(1).max(16000);
const timezone = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}, 'Invalid timezone');
export const schedule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('manual') }),
  z.object({ type: z.literal('continuous') }),
  z.object({ type: z.literal('interval'), seconds: z.number().int().positive() }),
  z.object({
    type: z.literal('daily'),
    time: z.string().regex(/^(?:[01]\\d|2[0-3]):[0-5]\\d$/),
    timezone,
  }),
  z.object({
    type: z.literal('cron'),
    expression: z.string().regex(/^(?:[0-9*,/-]+\\s+){4}[0-9*,/-]+$/),
    timezone,
  }),
]);
export const node = z.discriminatedUnion('type', [
  z.object({
    id,
    type: z.literal('agent'),
    instructions: text,
    provider: z.enum(['mock', 'codex', 'opencode']),
  }),
  z.object({ id, type: z.literal('timer'), seconds: z.number().int().positive() }),
  z.object({
    id,
    type: z.literal('condition'),
    predicate: z.object({
      field: z.enum(['success', 'score']),
      operator: z.enum(['eq', 'gte', 'lte']),
      value: z.union([z.boolean(), z.number()]),
    }),
  }),
  z.object({
    id,
    type: z.literal('action'),
    action: z.enum(['write_artifact', 'record_note']),
    input: z.record(z.unknown()),
  }),
]);
export const edge = z.object({
  from: id,
  to: id,
  when: z.enum(['always', 'true', 'false']).default('always'),
});
export const workflow = z
  .object({
    id,
    goal: text,
    metric: z.object({ name: id, direction: z.enum(['maximize', 'minimize']) }),
    status: z.enum(['draft', 'active', 'paused']),
    schedule,
    nodes: z.array(node).min(1).max(32),
    edges: z.array(edge).max(64),
    entry: id,
  })
  .superRefine((w, c) => {
    const ids = new Set(w.nodes.map((n) => n.id));
    const fail = (message: string) => c.addIssue({ code: 'custom', message });
    if (ids.size !== w.nodes.length || !ids.has(w.entry)) fail('Invalid node identity or entry');
    const seen = new Set<string>();
    for (const e of w.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) fail('Unknown edge reference');
      const n = w.nodes.find((n) => n.id === e.from);
      if (n?.type === 'condition' ? e.when === 'always' : e.when !== 'always')
        fail('Invalid edge predicate');
      const key = e.from + ':' + e.when;
      if (seen.has(key)) fail('Parallel edges unsupported');
      seen.add(key);
    }
    const reachable = new Set<string>();
    const visit = (v: string) => {
      if (reachable.has(v)) return;
      reachable.add(v);
      for (const e of w.edges) if (e.from === v) visit(e.to);
    };
    visit(w.entry);
    if (w.nodes.some((n) => !reachable.has(n.id))) fail('Unreachable node');
    if (
      w.schedule.type !== 'manual' &&
      w.schedule.type !== 'continuous' &&
      w.nodes.some((n) => n.type === 'timer')
    )
      fail('Avoid duplicate scheduling cadence');
  });
export const artifact = z.object({ id, path: z.string().min(1).max(1024), mediaType: id });
export const handoff = z.object({
  summary: z.string().max(4000),
  artifactIds: z.array(id).max(20),
});
export const jobResult = z.object({
  status: z.enum(['success', 'failed', 'waiting']),
  handoff: handoff.optional(),
  artifacts: z.array(artifact).max(20),
  score: z.number().finite().optional(),
});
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
export type Workflow = z.infer<typeof workflow>;
