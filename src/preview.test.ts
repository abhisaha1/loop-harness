import { it, expect } from 'vitest';
import { createApp } from './app';
import { openVersions } from './versions';
import { workflow } from '../packages/shared/index';
it('runs a saved three-job graph to its iteration boundary', async () => {
  const store = openVersions(':memory:');
  try {
    const graph = workflow.parse({
      id: 'w',
      goal: 'read',
      metric: { name: 'quality', direction: 'maximize' },
      status: 'draft',
      schedule: { type: 'manual' },
      entry: 'a',
      nodes: ['a', 'b', 'c'].map((id) => ({
        id,
        type: 'agent',
        provider: 'mock',
        instructions: id,
      })),
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a' },
      ],
    });
    const version = store.activate(graph, undefined, true);
    const response = await createApp(store).request('/api/workflows/w/preview', { method: 'POST' });
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.version).toBe(version);
    expect(result.state).toBe('boundary');
    expect(result.events.map((e: { nodeId: string }) => e.nodeId)).toEqual(['a', 'b', 'c']);
    expect(store.get('w', version)?.status).toBe('draft');
  } finally {
    store.close();
  }
});
