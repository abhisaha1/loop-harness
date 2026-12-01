import type { PromptSnapshot } from './settings/prompts';
import { workflow, type Workflow } from '../packages/shared/index';
import type { z } from 'zod';
import { node } from '../packages/shared/nodes';
import type { LoopState } from './loop';
import type { Provider, ProviderTool } from './providers';
import { executeAgentStep } from './execution/agent-step';
import type { HandoffResult } from './handoff/map';
type ResolvedHandoff = Extract<HandoffResult, { ok: true }>;
export type Cursor = {
  promptRevision?: number;
  version: string;
  nodeId: string;
  summary: string;
  success: boolean;
  score?: number;
  steps: number;
  resumeAt?: number;
  outputs?: Record<string, string[]>;
  priorSteps?: {
    nodeId: string;
    summary: string;
    artifactIds: string[];
    handoffSummary?: string;
  }[];
  loop?: LoopState;
};
export type ActionNode = Extract<z.infer<typeof node>, { type: 'action' }>;
export type AgentNode = Extract<z.infer<typeof node>, { type: 'agent' }>;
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
  return { version, nodeId: w.entry, summary: '', success: true, steps: 0, priorSteps: [] };
}
export type StepOptions = {
  now: number;
  prompts?: PromptSnapshot;
  signal: AbortSignal;
  action?: (node: ActionNode, cursor: Cursor) => Promise<ActionResult>;
  providers?: Partial<Record<'mock' | 'codex' | 'opencode', Provider>>;
  resolveSkill?: (id: string) => Promise<string | undefined>;
  searchLearnings?: (query: string) => string[];
  readArtifacts?: (ids: string[], mode?: 'handoff') => { name: string; content: string }[];
  handoffMapper?: () => Provider | undefined;
  recordMappedHandoff?: (nodeId: string, from: string, result: ResolvedHandoff) => void;
  saveAgentOutput?: (name: string, media: string, bytes: Buffer) => string;
  toolsForAgent?: (node: AgentNode, cursor: Cursor) => ProviderTool[];
  recordAgentInput?: (nodeId: string, prompt: string) => void;
};
export async function step(
  graph: Workflow,
  version: string,
  cursor: Cursor,
  options: StepOptions,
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
    const executed = await executeAgentStep(w, n, next, options);
    if (executed.state) return { state: executed.state, cursor: executed.cursor };
    next = executed.cursor;
    action = executed.action;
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
  next.priorSteps = [
    ...(next.priorSteps ?? []),
    {
      nodeId: n.id,
      summary: next.summary,
      ...(n.type === 'agent' && action && { handoffSummary: action.summary }),
      artifactIds: action?.artifacts ?? [],
    },
  ].slice(-20);
  const edge = w.edges.find((e) => e.from === n.id && e.when === branch);
  if (!edge) return { state: 'succeeded', cursor: next, action };
  next.nodeId = edge.to;
  return { state: edge.to === w.entry ? 'boundary' : 'ready', cursor: next, action };
}
