import type { Workflow } from '../../packages/shared/index';

export type SavedWorkflow = { version: string; graph: Workflow };

export async function saveWorkflow(graph: Workflow): Promise<SavedWorkflow> {
  const response = await fetch('/api/workflows', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(graph),
  });
  if (!response.ok) throw Error('Unable to save draft');
  return response.json();
}
