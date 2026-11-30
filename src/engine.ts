import { workflow, type Workflow } from '../packages/shared/index';
import type { z } from 'zod';
import { node } from '../packages/shared/nodes';
import type { LoopState } from './loop';
import { mockProvider, type Provider } from './providers';
export type Cursor = {
  version: string;
  nodeId: string;
  summary: string;
  success: boolean;
  score?: number;
  steps: number;
  resumeAt?: number;
  outputs?: Record<string, string[]>;
  loop?: LoopState;
};
export type ActionNode = Extract<z.infer<typeof node>, { type: 'action' }>;
export type ActionResult = {
  summary: string;
  status?: 'failed' | 'blocked' | 'cancelled';
  success?: boolean;
  score?: number;
  artifacts?: string[];
  outcome?: string;
};
export type Step = {
  state: 'ready' | 'waiting' | 'boundary' | 'succeeded' | 'failed' | 'blocked' | 'cancelled';
  cursor: Cursor;
  action?: ActionResult;
};
export function start(graph: Workflow, version: string): Cursor {
  const w = workflow.parse(graph);
  if (w.status !== 'active') throw new Error('Workflow must be active');
  return { version, nodeId: w.entry, summary: '', success: true, steps: 0 };
}
export async function step(
  graph: Workflow,
  version: string,
  cursor: Cursor,
  options: {
    now: number;
    signal: AbortSignal;
    action?: (node: ActionNode, cursor: Cursor) => Promise<ActionResult>;
    providers?: Partial<Record<'mock' | 'codex' | 'opencode', Provider>>;
    resolveSkill?: (id: string) => Promise<string | undefined>;
    searchLearnings?: (query: string) => string[];
  },
): Promise<Step> {
  const w = workflow.parse(graph);
  if (cursor.version !== version) throw new Error('Pinned version mismatch');
  if (options.signal.aborted) return { state: 'cancelled', cursor };
  if (cursor.steps >= 64) return { state: 'blocked', cursor };
  const n = w.nodes.find((n) => n.id === cursor.nodeId);
  if (!n) throw new Error('Unknown node');
  let next = { ...cursor };
  let branch: 'always' | 'true' | 'false' = 'always';
  let action: ActionResult | undefined;
  if (n.type === 'timer') {
    if (next.resumeAt === undefined)
      return { state: 'waiting', cursor: { ...next, resumeAt: options.now + n.seconds * 1000 } };
    if (options.now < next.resumeAt) return { state: 'waiting', cursor: next };
    delete next.resumeAt;
  } else if (n.type === 'agent') {
    let skill = '';
    if (n.skill) {
      const content = await options.resolveSkill?.(n.skill);
      if (!content)
        return {
          state: 'blocked',
          cursor: { ...cursor, summary: 'Selected skill is not installed' },
        };
      skill = '\n\nInstalled skill instructions:\n' + content;
    }
    const learnings = options.searchLearnings?.(n.instructions) ?? [];
    const learned = learnings.length
      ? '\n\nRelevant workflow learnings:\n' + learnings.join('\n')
      : '';
    const provider =
      options.providers?.[n.provider] ?? (n.provider === 'mock' ? mockProvider : undefined);
    if (!provider) return { state: 'blocked', cursor };
    const result = await provider.run(
      (n.instructions + skill + learned + '\nPrior handoff:\n' + next.summary).slice(0, 12000),
      options.signal,
    );
    next = {
      ...next,
      summary: result.summary.slice(0, 4000),
      success: result.status === 'success',
    };
    if (result.status !== 'success') return { state: result.status, cursor: next };
  } else if (n.type === 'condition') {
    const p = n.predicate;
    const actual = p.field === 'success' ? next.success : next.score;
    if (actual === undefined || typeof actual !== typeof p.value)
      return { state: 'blocked', cursor };
    const matches =
      p.operator === 'eq'
        ? actual === p.value
        : typeof actual === 'number' &&
          typeof p.value === 'number' &&
          (p.operator === 'gte' ? actual >= p.value : actual <= p.value);
    branch = matches ? 'true' : 'false';
  } else {
    if (!options.action) return { state: 'blocked', cursor };
    action = await options.action(n, next);
    next = {
      ...next,
      success: action.success ?? !action.status,
      summary: action.summary.slice(0, 4000),
      score: action.score ?? next.score,
      outputs: { ...next.outputs, [n.id]: action.artifacts ?? [] },
    };
    if (action.status) return { state: action.status, cursor: next, action };
  }
  next.steps++;
  const edge = w.edges.find((e) => e.from === n.id && e.when === branch);
  if (!edge) return { state: 'succeeded', cursor: next, action };
  next.nodeId = edge.to;
  return { state: edge.to === w.entry ? 'boundary' : 'ready', cursor: next, action };
}
