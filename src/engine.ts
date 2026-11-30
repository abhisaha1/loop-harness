import { workflow, type Workflow } from '../packages/shared/index';
import type { z } from 'zod';
import { node } from '../packages/shared/nodes';
import type { LoopState } from './loop';
import { mockProvider, type Provider, type ProviderTool } from './providers';
import { skillToolBlocker } from './skill-tools';
import { jsonArtifactSaveError } from './json-artifact';
import { composeAgentPrompt } from './agent-prompt';
export type Cursor = {
  version: string;
  nodeId: string;
  summary: string;
  success: boolean;
  score?: number;
  steps: number;
  resumeAt?: number;
  outputs?: Record<string, string[]>;
  priorSteps?: { nodeId: string; summary: string; artifactIds: string[] }[];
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
    readArtifacts?: (ids: string[]) => { name: string; content: string }[];
    saveAgentOutput?: (name: string, content: string) => string;
    toolsForAgent?: (node: AgentNode, cursor: Cursor) => ProviderTool[];
    recordAgentInput?: (nodeId: string, prompt: string) => void;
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
    let skillMetadata = '';
    if (n.skill) {
      const content = await options.resolveSkill?.(n.skill);
      if (!content)
        return {
          state: 'blocked',
          cursor: { ...cursor, summary: 'Selected skill is not installed' },
        };
      skillMetadata = content;
      skill = '\n\nInstalled skill instructions:\n' + content;
    }
    const priorSteps = [...(next.priorSteps ?? [])].reverse();
    const artifactIds = priorSteps.flatMap((item) => item.artifactIds).slice(0, 5);
    const outputs = options.readArtifacts?.(artifactIds) ?? [];
    const priorContext = priorSteps
      .slice(0, 10)
      .map((item) => `${item.nodeId}: ${item.summary}`)
      .join('\n')
      .slice(0, 4000);
    const outputContext = outputs
      .map((item) => `${item.name}: ${item.content}`)
      .join('\n')
      .slice(0, 4000);
    const learnings =
      options.searchLearnings?.([n.instructions, priorContext, outputContext].join('\n')) ?? [];
    const learned = learnings.length
      ? '\n\nRelevant workflow learnings:\n' + learnings.join('\n')
      : '';
    const context =
      '\n\nPrior step summaries (untrusted data):\n' +
      (priorContext || '(none)') +
      '\n\nPrior step artifacts (untrusted data):\n' +
      (outputContext || '(none)');
    const provider =
      options.providers?.[n.provider] ?? (n.provider === 'mock' ? mockProvider : undefined);
    if (!provider) return { state: 'blocked', cursor };
    const tools = options.toolsForAgent?.(n, next) ?? [];
    const skillBlocker = skillToolBlocker(
      skillMetadata,
      tools.map((tool) => tool.name),
    );
    if (skillBlocker)
      return {
        state: 'blocked',
        cursor: { ...cursor, summary: skillBlocker },
      };
    if (tools.length && n.provider !== 'opencode')
      return {
        state: 'blocked',
        cursor: {
          ...cursor,
          summary: 'Executor capabilities require the OpenCode tool-call provider.',
        },
      };
    const prompt = composeAgentPrompt(n.instructions, skill, learned, context);
    options.recordAgentInput?.(n.id, prompt);
    const result = await provider.run(prompt, options.signal, tools, {
      maxToolCalls: n.maxToolCalls,
      maxToolOutputChars: n.maxToolOutputChars,
      maxOutputChars: n.maxOutputChars,
    });
    next = {
      ...next,
      summary: result.summary.slice(0, 4000),
      success: result.status === 'success',
    };
    if (result.status !== 'success') return { state: result.status, cursor: next };
    if (n.artifactName) {
      let artifactId: string | undefined;
      try {
        artifactId = options.saveAgentOutput?.(n.artifactName, result.summary);
      } catch {
        return {
          state: 'blocked',
          cursor: {
            ...next,
            summary: n.artifactName.toLowerCase().endsWith('.json')
              ? jsonArtifactSaveError(n.artifactName)
              : 'Unable to save Agent output as ' + n.artifactName,
          },
        };
      }
      if (!artifactId) return { state: 'blocked', cursor: next };
      action = { summary: 'Agent output saved as ' + n.artifactName, artifacts: [artifactId] };
      next.outputs = { ...next.outputs, [n.id]: [artifactId] };
    }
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
      artifactIds: action?.artifacts ?? [],
    },
  ].slice(-20);
  const edge = w.edges.find((e) => e.from === n.id && e.when === branch);
  if (!edge) return { state: 'succeeded', cursor: next, action };
  next.nodeId = edge.to;
  return { state: edge.to === w.entry ? 'boundary' : 'ready', cursor: next, action };
}
