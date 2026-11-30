import { it, expect } from 'vitest';
import { planDraft } from './planner';

it('preserves the original goal and rejects malformed output', async () => {
  const signal = new AbortController().signal;
  const graph = await planDraft(
    'read',
    {
      async run() {
        return {
          status: 'success',
          summary: JSON.stringify({
            goal: 'changed',
            status: 'active',
            metric: { name: 'quality', direction: 'maximize' },
            entry: 'a',
            nodes: [{ id: 'a', type: 'agent', provider: 'mock', instructions: 'read' }],
            edges: [],
          }),
        };
      },
    },
    signal,
  );
  expect(graph.goal).toBe('read');
  expect(graph.status).toBe('draft');
  await expect(
    planDraft(
      'read',
      {
        async run() {
          return { status: 'success', summary: 'bad' };
        },
      },
      signal,
    ),
  ).rejects.toThrow();
});
