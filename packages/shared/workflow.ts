import { z } from 'zod';
import { id, text } from './primitives';
import { schedule } from './schedule';
import { node, edge } from './nodes';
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
      if (e.handoff) {
        const receiver = w.nodes.find((node) => node.id === e.to);
        if (
          (n?.type !== 'agent' && n?.type !== 'action') ||
          receiver?.type !== 'agent' ||
          e.to === w.entry ||
          e.to === e.from
        )
          fail('A mapped handoff must connect an output step to a downstream agent.');
        else if (receiver.handoffFrom && receiver.handoffFrom !== e.from)
          fail('The agent is pinned to a different handoff source.');
      }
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
    w.nodes.forEach((n, index) => {
      if (n.type === 'agent' && n.skillRevision && n.skillRevision.source !== n.skill)
        fail('Skill revision must identify the installed skill used by its step');
      if (
        n.type === 'agent' &&
        n.handoffFrom &&
        (n.id === w.entry ||
          n.handoffFrom === n.id ||
          !w.edges.some((edge) => edge.from === n.handoffFrom && edge.to === n.id))
      )
        fail('A pinned handoff must come from an immediately preceding step');
      if (!reachable.has(n.id))
        c.addIssue({ code: 'custom', message: 'Unreachable node', path: ['nodes', index] });
    });
    if (
      w.schedule.type !== 'manual' &&
      w.schedule.type !== 'continuous' &&
      w.nodes.some((n) => n.type === 'timer')
    )
      fail('Avoid duplicate scheduling cadence');
  });

export type Workflow = z.infer<typeof workflow>;
