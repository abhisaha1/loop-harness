import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { reviewRecordedRun } from './evolution-review';
import type { Provider } from './providers';

const graph = workflow.parse({
  id: 'workflow',
  goal: 'Gather and verify sources',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'research',
  nodes: [{ id: 'research', type: 'agent', provider: 'opencode', instructions: 'Gather sources' }],
  edges: [],
});
const evidence = { sources: [], learnings: [] };

function response(reason: unknown) {
  return {
    status: 'success' as const,
    summary: JSON.stringify({ reason, recommendation: null }),
  };
}

test('retains a detailed reason above the previous limit without retrying', async () => {
  const reason = 'The recorded result provides sufficient detail. '.repeat(22).trim();
  expect(reason.length).toBeGreaterThan(900);
  const run = vi.fn<Provider['run']>().mockResolvedValue(response(reason));
  await expect(
    reviewRecordedRun({ run }, graph, 'run', evidence, AbortSignal.timeout(1000)),
  ).resolves.toMatchObject({ reason, recommendation: null });
  expect(run).toHaveBeenCalledOnce();
});

test.each([{ issue: 'Reason was returned as an object' }, undefined, ' ', 'x'.repeat(2401)])(
  'retries an invalid reason with the field error and format instructions',
  async (invalidReason) => {
    const reason = 'Use smaller source excerpts and compare the number of verified items.';
    const run = vi
      .fn<Provider['run']>()
      .mockResolvedValueOnce(response(invalidReason))
      .mockResolvedValueOnce(response(reason));
    await expect(
      reviewRecordedRun({ run }, graph, 'run', evidence, AbortSignal.timeout(1000)),
    ).resolves.toMatchObject({ reason });
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[0][0]).toContain('one non-empty string');
    expect(run.mock.calls[1][0]).toContain('unexpected JSON format for reason');
    expect(run.mock.calls[1][0]).toContain('reason must fit within 2400 characters');
  },
);
