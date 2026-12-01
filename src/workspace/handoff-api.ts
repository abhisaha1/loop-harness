import type { RunReceipt } from './run-api';
import type { Handoff } from '../../packages/shared/index';
import type { HandoffPreview } from '../handoff/recorded';

export async function previewHandoff(
  workflowId: string,
  input: { from: string; to: string; runId: string; handoff?: Handoff },
): Promise<{ handoff: Handoff | null; preview: HandoffPreview | null }> {
  const response = await fetch(
    '/api/workflows/' + encodeURIComponent(workflowId) + '/handoffs/preview',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Unable to preview handoff.');
  return result;
}

export function finishedRunId(run: RunReceipt | null, workflowId?: string) {
  if (run?.source === 'native' && run.workflowId === workflowId && run.finishedAt !== null)
    return run.id;
}
