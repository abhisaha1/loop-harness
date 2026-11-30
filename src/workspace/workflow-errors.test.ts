import { expect, test } from 'vitest';
import { workflow } from '../../packages/shared/index';
import { newJob } from './saved-graph';
import { workflowErrorMessage } from './workflow-errors';

test('formats an unreachable-node validation error as a reconnect instruction', () => {
  const parsed = workflow.safeParse({
    id: 'workflow',
    goal: 'test',
    metric: { name: 'quality', direction: 'maximize' },
    status: 'draft',
    schedule: { type: 'manual' },
    entry: 'first',
    nodes: [
      { id: 'first', type: 'agent', instructions: 'do first', provider: 'mock' },
      { id: 'second', type: 'agent', instructions: 'do second', provider: 'mock' },
    ],
    edges: [],
  });
  const second = newJob('agent', 1);
  second.data.label = 'Second step';
  expect(parsed.success).toBe(false);
  if (!parsed.success) {
    expect(workflowErrorMessage(parsed.error, [newJob('agent', 0), second])).toContain(
      'Second step cannot be reached from the workflow entry. Connect it to the entry path or remove it',
    );
  }
});
