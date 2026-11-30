import { it, expect } from 'vitest';
import { createApp } from './app';
import { openVersions } from './versions';
it('creates independent drafts and rejects duplicate or active creation', async () => {
  const store = openVersions(':memory:');
  try {
    const app = createApp(store);
    const graph = {
      id: 'a',
      goal: 'read',
      metric: { name: 'quality', direction: 'maximize' },
      status: 'draft',
      schedule: { type: 'manual' },
      entry: 'x',
      nodes: [{ id: 'x', type: 'agent', provider: 'mock', instructions: 'read' }],
      edges: [],
    };
    const post = (body: unknown) =>
      app.request('/api/workflows', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await post(graph)).status).toBe(201);
    expect((await post(graph)).status).toBe(409);
    expect((await post({ ...graph, id: 'b' })).status).toBe(201);
    expect((await post({ ...graph, id: 'c', status: 'active' })).status).toBe(400);
    expect(await (await app.request('/api/workflows')).json()).toHaveLength(2);
  } finally {
    store.close();
  }
});
