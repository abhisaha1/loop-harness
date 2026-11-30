import { start, step } from '../engine';
import { workflow, type Workflow } from '../../packages/shared/index';
import type { openRunHistory } from '../run-history';

export async function executePreview(
  graph: Workflow,
  version: string,
  history?: ReturnType<typeof openRunHistory>,
) {
  const active = workflow.parse({ ...graph, status: 'active' });
  let cursor = start(active, version);
  const runId = history?.start(graph.id, version, cursor.nodeId);
  const events: { nodeId: string; state: string; summary: string }[] = [];
  const signal = AbortSignal.timeout(15000);
  for (let i = 0; i < 64; i++) {
    const nodeId = cursor.nodeId;
    const result = await step(active, version, cursor, {
      now: Date.now(),
      signal,
      resolveSkill: async (id) => `[Mock preview for installed skill ${id}]`,
    });
    cursor = result.cursor;
    const event = { nodeId, state: result.state, summary: cursor.summary };
    events.push(event);
    const status =
      result.state === 'ready' || result.state === 'boundary' ? 'running' : result.state;
    history?.record(
      runId!,
      { ...event, occurredAt: Date.now(), artifacts: [] },
      status,
      cursor.nodeId,
    );
    if (result.state !== 'ready') return { runId, version, state: result.state, events };
  }
  history?.record(
    runId!,
    {
      nodeId: cursor.nodeId,
      state: 'blocked',
      summary: 'Step limit reached',
      occurredAt: Date.now(),
      artifacts: [],
    },
    'blocked',
  );
  return { runId, version, state: 'blocked', events };
}
