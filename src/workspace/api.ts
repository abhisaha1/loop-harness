import type { Workflow } from '../../packages/shared/index';

export type SavedWorkflow = { version: string; graph: Workflow; archived?: boolean };
export type SkillSummary = {
  id: string;
  name: string;
  description: string;
  tools: string[];
  source: string;
  path: string;
  revision: string;
  installedAt: string;
};
export type SkillListing = Omit<SkillSummary, 'id' | 'installedAt' | 'revision'> & {
  ref: string;
  revision: string;
};
export type ExecutorCapability = {
  id: string;
  name: string;
  description: string;
  tools: string[];
  available: boolean;
};

export async function listExecutorCapabilities(): Promise<ExecutorCapability[]> {
  const response = await fetch('/api/executor/capabilities');
  if (!response.ok) throw Error('Unable to load executor capabilities');
  return response.json();
}

export async function listExecutorSecrets(): Promise<string[]> {
  const response = await fetch('/api/executor/secrets');
  if (!response.ok) throw Error('Unable to load configured executor secrets');
  return response.json();
}

export async function listSkills(): Promise<SkillSummary[]> {
  const response = await fetch('/api/skills');
  if (!response.ok) throw Error('Unable to load installed skills');
  return response.json();
}
export async function browseSkills(source: string): Promise<SkillListing[]> {
  const response = await fetch('/api/skills/catalog?source=' + encodeURIComponent(source));
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Error(body?.error || 'Unable to browse skills');
  return body;
}
export async function installSkill(skill: SkillListing): Promise<SkillSummary> {
  const response = await fetch('/api/skills', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(skill),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Error(body?.error || 'Unable to install skill');
  return body;
}
export async function removeSkill(id: string): Promise<void> {
  const response = await fetch('/api/skills/' + encodeURIComponent(id), { method: 'DELETE' });
  if (!response.ok) throw Error('Unable to remove skill');
}

export async function saveWorkflow(graph: Workflow): Promise<SavedWorkflow> {
  const response = await fetch('/api/workflows', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(graph),
  });
  if (!response.ok) throw Error('Unable to save draft');
  return response.json();
}

export async function saveWorkflowVersion(
  workflowId: string,
  expectedVersion: string,
  graph: Workflow,
): Promise<SavedWorkflow> {
  const response = await fetch('/api/workflows/' + encodeURIComponent(workflowId) + '/versions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedVersion, graph }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Error(body?.error || 'Unable to save workflow changes');
  return body;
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

export async function setWorkflowTrash(
  item: SavedWorkflow,
  archived: boolean,
): Promise<SavedWorkflow> {
  const response = await fetch('/api/workflows/' + encodeURIComponent(item.graph.id) + '/trash', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: item.version, archived }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw Error(result?.error ?? 'Could not change workflow Trash status.');
  return result;
}
