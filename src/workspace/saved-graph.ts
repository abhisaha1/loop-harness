import type { Workflow } from '../../packages/shared/index';
import type { Job } from './job-card';
import { createId } from './create-id';

export type WorkflowNode = Workflow['nodes'][number];
export type ActionName = Extract<WorkflowNode, { type: 'action' }>['action'];
export const actionLabels: Record<ActionName, string> = {
  google_report: 'Google reports',
  search_opportunity: 'Search opportunity',
  newsroom_run: 'Run Newsroom',
  record_note: 'Record note',
  write_artifact: 'Write artifact',
};

function connectedStepOrder(graph: Workflow): WorkflowNode[] {
  const remaining = new Map(graph.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, string[]>();
  for (const { from, to } of graph.edges) {
    const targets = outgoing.get(from) ?? [];
    targets.push(to);
    outgoing.set(from, targets);
  }

  const ordered: WorkflowNode[] = [];
  const pending = [graph.entry];
  for (const id of pending) {
    const node = remaining.get(id);
    if (!node) continue;
    remaining.delete(id);
    ordered.push(node);
    pending.push(...(outgoing.get(id) ?? []));
  }
  return [...ordered, ...remaining.values()];
}

export function savedGraphToNodes(graph: Workflow): Job[] {
  return connectedStepOrder(graph).map((spec, index) => ({
    id: spec.id,
    type: 'job',
    position: { x: 0, y: index * 145 },
    data: {
      label:
        spec.type === 'action' ? String(spec.input.label ?? actionLabels[spec.action]) : spec.id,
      kind: spec.type,
      provider: spec.type === 'agent' ? spec.provider : 'Loop Harness',
      spec,
    },
  }));
}

export function serializeJob(job: Job, instructions: string | undefined): WorkflowNode {
  const spec = job.data.spec;
  if (spec?.type === 'action') return { ...spec, input: { ...spec.input, label: job.data.label } };
  if (spec && spec.type !== 'agent') return spec;
  return {
    ...(spec?.type === 'agent' ? spec : {}),
    id: job.id,
    type: 'agent',
    provider: spec?.provider ?? 'mock',
    instructions: instructions || job.data.label,
  };
}

export type NewStep = ActionName | 'agent' | 'condition' | 'timer';
export const newSteps: Record<NewStep, string> = {
  agent: 'Agent',
  condition: 'Condition',
  timer: 'Wait',
  ...actionLabels,
};

export function newJob(step: NewStep, index: number): Job {
  const id = createId();
  const spec: WorkflowNode =
    step === 'agent'
      ? { id, type: 'agent', provider: 'mock', instructions: 'Describe the work for this agent.' }
      : step === 'timer'
        ? { id, type: 'timer', seconds: 60 }
        : step === 'condition'
          ? { id, type: 'condition', predicate: { field: 'success', operator: 'eq', value: true } }
          : { id, type: 'action', action: step, input: {} };
  return {
    id,
    type: 'job',
    position: { x: 0, y: index * 145 },
    data: {
      label: newSteps[step],
      kind: spec.type,
      provider: spec.type === 'agent' ? 'Mock' : 'Loop Harness',
      spec,
    },
  };
}
