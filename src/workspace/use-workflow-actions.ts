import type { Dispatch, SetStateAction } from 'react';
import type { Edge } from '@xyflow/react';
import { workflow } from '../../packages/shared/index';
import { generateWorkflow, saveWorkflow, saveWorkflowVersion, type SavedWorkflow } from './api';
import type { Job } from './job-card';
import { serializeJob } from './saved-graph';
import type { Workflow } from '../../packages/shared/index';
import type { useRunHistory } from './use-run-history';
import { createId } from './create-id';
import { workflowErrorMessage } from './workflow-errors';

type Props = {
  goal: string;
  metric: Workflow['metric'];
  schedule: Workflow['schedule'];
  selectedWorkflow?: SavedWorkflow;
  nodes: Job[];
  edges: Edge[];
  instructions: Record<string, string>;
  draft: string;
  history: ReturnType<typeof useRunHistory>;
  setSaved: Dispatch<SetStateAction<SavedWorkflow[]>>;
  setSelectedWorkflow: Dispatch<SetStateAction<SavedWorkflow | undefined>>;
  setEvents: Dispatch<SetStateAction<{ nodeId: string; state: string; summary: string }[]>>;
  setTab: Dispatch<SetStateAction<string>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setMessage: Dispatch<SetStateAction<string>>;
  setCreating: Dispatch<SetStateAction<boolean>>;
  load: (item: SavedWorkflow) => void;
};

export function createWorkflowActions(state: Props) {
  async function save(preview: boolean) {
    state.setBusy(true);
    state.setMessage('');
    try {
      const workflowId = state.selectedWorkflow?.graph.id ?? createId();
      const expectedVersion = state.selectedWorkflow?.version;
      const graph = workflow.parse({
        id: workflowId,
        goal: state.goal,
        metric: state.metric,
        status: 'draft',
        schedule: state.schedule,
        entry:
          state.nodes.find((node) => node.id === state.selectedWorkflow?.graph.entry)?.id ??
          state.nodes[0]?.id,
        nodes: state.nodes.map((node) => serializeJob(node, state.instructions[node.id])),
        edges: state.edges.map((edge) => ({
          from: edge.source,
          to: edge.target,
          when: edge.label === 'true' || edge.label === 'false' ? edge.label : 'always',
        })),
      });
      const item = expectedVersion
        ? await saveWorkflowVersion(workflowId, expectedVersion, graph)
        : await saveWorkflow(graph);
      state.setSaved((items) => {
        const existing = items.some((saved) => saved.graph.id === workflowId);
        return existing
          ? items.map((saved) => (saved.graph.id === workflowId ? item : saved))
          : [...items, item];
      });
      state.setSelectedWorkflow(item);
      if (!expectedVersion) state.history.selectWorkflow(graph.id);
      const path = '/workflows/' + encodeURIComponent(graph.id);
      if (window.location.pathname !== path) window.history.pushState({}, '', path);
      state.setMessage(
        expectedVersion
          ? state.selectedWorkflow?.graph.status === 'active'
            ? 'Changes saved as a draft version. Activate it to use them.'
            : 'Draft changes saved.'
          : 'Draft workflow saved.',
      );
      if (preview) await previewDraft(graph.id, state);
    } catch (error) {
      state.setMessage(workflowErrorMessage(error, state.nodes));
    } finally {
      state.setBusy(false);
    }
  }

  async function generate() {
    state.setBusy(true);
    state.setMessage('');
    try {
      state.load({ version: '', graph: await generateWorkflow(state.draft) });
      state.setCreating(false);
      state.setMessage('AI draft generated; review and save it.');
    } catch (error) {
      state.setMessage(error instanceof Error ? error.message : 'Planning failed');
    } finally {
      state.setBusy(false);
    }
  }

  return { save, generate };
}

async function previewDraft(workflowId: string, state: Props) {
  const run = await fetch('/api/workflows/' + workflowId + '/preview', { method: 'POST' });
  if (!run.ok) throw Error('Preview failed');
  const result = await run.json();
  state.setEvents(result.events);
  await state.history.refresh(workflowId, result.runId);
  state.setTab('Logs');
  state.setMessage('Mock preview: ' + result.state);
}
