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
  input?: string;
  occurredAt: number;
  artifacts: string[];
};
export type HandoffReceipt = {
  run: string;
  job: string;
  summary: string;
  nextActions: string[];
  artifactIds: string[];
  questions: string[];
};
export type LearningRecord = { id: string; source: string; body: string; created: number };
export type ArtifactRecord = {
  id: string;
  run: string;
  name: string;
  media: string;
  checksum: string;
  size: number;
};

async function readJson<T>(url: string, error: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw Error(error);
  return response.json();
}

export function fetchHandoffs(workflowId: string, runId?: string) {
  const query = runId ? '?run=' + encodeURIComponent(runId) : '';
  return readJson<HandoffReceipt[]>(
    '/api/workflows/' + encodeURIComponent(workflowId) + '/handoffs' + query,
    'Unable to fetch handoffs',
  );
}
export function fetchLearnings(workflowId: string) {
  return readJson<LearningRecord[]>(
    '/api/workflows/' + encodeURIComponent(workflowId) + '/learnings',
    'Unable to fetch learnings',
  );
}
export async function saveLearning(workflowId: string, body: string) {
  const response = await fetch('/api/workflows/' + encodeURIComponent(workflowId) + '/learnings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'manual', body }),
  });
  if (!response.ok) throw Error('Unable to save learning');
}
export function fetchArtifacts(workflowId: string) {
  return readJson<ArtifactRecord[]>(
    '/api/workflows/' + encodeURIComponent(workflowId) + '/artifacts',
    'Unable to fetch artifacts',
  );
}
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

export type RunLearning = {
  id: string;
  step: string;
  artifact: string;
  body: string;
  saved: boolean;
};

function runLearningUrl(workflowId: string, runId: string) {
  return (
    '/api/workflows/' +
    encodeURIComponent(workflowId) +
    '/runs/' +
    encodeURIComponent(runId) +
    '/learnings'
  );
}

export function fetchRunLearnings(workflowId: string, runId: string) {
  return readJson<RunLearning[]>(
    runLearningUrl(workflowId, runId),
    'Unable to fetch suggested learnings',
  );
}

export async function saveRunLearning(workflowId: string, runId: string, id: string) {
  const response = await fetch(runLearningUrl(workflowId, runId), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw Error(result?.error ?? 'Unable to save suggested learning');
  }
}
