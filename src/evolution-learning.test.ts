import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { createLearningValidator, learningEvidence } from './evolution-learning';

const graph = workflow.parse({
  id: 'check',
  goal: 'Summarize the shipment',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'agent',
  nodes: [{ id: 'agent', type: 'agent', provider: 'opencode', instructions: 'Summarize' }],
  edges: [],
});
const log = { runId: 'run', nodeId: 'agent', occurredAt: 0, artifacts: [] };

test('rejects a judge quote that appears only in startup input, never in step output', async () => {
  const evidence = learningEvidence('run', { id: 'l', body: 'It says 99 fixes.' }, [
    { ...log, state: 'input', summary: 'Startup instruction', input: 'It says 99 fixes.' },
    { ...log, state: 'succeeded', summary: 'Atlas shipped 12 fixes.' },
  ]);
  const run = vi.fn(async () => ({
    status: 'success' as const,
    summary: JSON.stringify({
      supported: true,
      step: 'agent',
      quote: 'It says 99 fixes.',
      reason: 'Claimed to match',
    }),
  }));
  await expect(
    createLearningValidator({ run })(graph, evidence, AbortSignal.timeout(1000)),
  ).resolves.toEqual({
    supported: false,
    reason: 'The cited quote was absent from the chosen step output.',
  });
  expect(evidence.outputs).toEqual([{ step: 'agent', output: 'Atlas shipped 12 fixes.' }]);
});

test('keeps verdict diagnostics readable without saving the raw response', async () => {
  const evidence = learningEvidence('run', { id: 'l', body: 'It says 99 fixes.' }, [
    { ...log, state: 'succeeded', summary: 'Atlas shipped 12 fixes.' },
  ]);
  const run = vi.fn(async () => ({
    status: 'success' as const,
    summary: 'Unexpected free text with private model data',
  }));
  await expect(
    createLearningValidator({ run })(graph, evidence, AbortSignal.timeout(1000)),
  ).rejects.toThrow('The learning judge returned an incomplete or ambiguous JSON response.');
});
