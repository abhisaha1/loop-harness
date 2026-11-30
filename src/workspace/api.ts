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

export async function generateWorkflow(goal: string): Promise<Workflow> {
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ goal }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Error(body?.error || 'Unable to generate draft');
  }
  return response.json();
}
