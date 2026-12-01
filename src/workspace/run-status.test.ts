import { expect, test } from 'vitest';
import { stepStates } from './run-status';
import type { RunReceipt } from './run-api';

const run: RunReceipt = {
  id: 'run',
  workflowId: 'w',
  version: 'v1',
  source: 'native',
  startedAt: 0,
  updatedAt: 2,
  finishedAt: null,
  state: 'running',
  currentNode: 'research',
  blocker: null,
  nextRunAt: null,
};
const event = (nodeId: string, state: string, runId = run.id) => ({
  nodeId,
  state,
  runId,
  occurredAt: 1,
  summary: state,
  artifacts: [],
});

test('step badges keep their lifecycle status while input and tool events arrive', () => {
  const events = [
    event('discover', 'ready'),
    event('research', 'input'),
    event('research', 'tool'),
    event('other', 'failed', 'old-run'),
  ];
  expect([...stepStates(run, events)]).toEqual([
    ['discover', 'succeeded'],
    ['research', 'running'],
  ]);
  expect(
    stepStates({ ...run, state: 'blocked', currentNode: null }, [
      ...events,
      event('research', 'blocked'),
    ]).get('research'),
  ).toBe('blocked');
});
