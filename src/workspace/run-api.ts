export type RunReceipt = {
  id: string;
  workflowId: string;
  version: string;
  source: 'native' | 'hermes' | 'letterpad';
  startedAt: number;
  updatedAt: number;
  finishedAt: number | null;
  state: string;
  currentNode: string | null;
  blocker: string | null;
  nextRunAt: number | null;
};
export type StepReceipt = {
  runId: string;
  nodeId: string;
  state: string;
  summary: string;
  occurredAt: number;
  artifacts: string[];
};
export async function fetchRuns(workflowId: string): Promise<RunReceipt[]> {
  const response = await fetch('/api/workflows/' + encodeURIComponent(workflowId) + '/runs');
  if (!response.ok) throw Error('Unable to fetch run history');
  return response.json();
}
export async function fetchRun(workflowId: string, runId: string) {
  const response = await fetch(
    '/api/workflows/' + encodeURIComponent(workflowId) + '/runs/' + encodeURIComponent(runId),
  );
  if (!response.ok) throw Error('Unable to fetch run');
  return response.json() as Promise<RunReceipt & { events: StepReceipt[] }>;
}
