import { expect, test } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openVersions } from './versions';
import { evolveAtBoundary, rollbackRegression } from './evolution-loop';

test('promotes an improvement, rejects a worse candidate and rolls back a regression', async () => {
  const versions = openVersions(':memory:');
  try {
    const graph = workflow.parse({
      id: 'w',
      goal: 'quality',
      metric: { name: 'quality', direction: 'maximize' },
      status: 'active',
      schedule: { type: 'manual' },
      entry: 'a',
      nodes: [{ id: 'a', type: 'agent', provider: 'mock', instructions: 'write' }],
      edges: [],
    });
    const initial = versions.activate(graph, undefined, true);
    const decisions: string[] = [];
    let regression = false;
    const options: Parameters<typeof evolveAtBoundary>[0] = {
      versions,
      minimumImprovement: 1,
      validate: (g) => {
        workflow.parse(g);
      },
      record: (event) => decisions.push(event.decision),
      propose: async (g, version) => ({
        baseVersion: version,
        rationale: 'change instructions',
        entry: g.entry,
        nodes: g.nodes.map((node) => ({ ...node, instructions: 'verify' })),
        edges: g.edges,
      }),
      evaluate: async (g, fixture) => {
        expect(fixture).toBe('fixed');
        const node = g.nodes[0];
        const changed = node.type === 'agent' && node.instructions === 'verify';
        return { score: changed ? (regression ? 0 : 2) : 1, passed: true };
      },
    };
    const promoted = await evolveAtBoundary(options, graph.id, 'fixed', initial);
    expect(promoted).toBeDefined();
    expect(versions.head(graph.id)).toBe(promoted);
    expect(await evolveAtBoundary(options, graph.id, 'fixed', promoted!)).toBeUndefined();
    regression = true;
    const restored = await rollbackRegression(options, graph.id, promoted!, initial, 'fixed');
    expect(versions.head(graph.id)).toBe(restored);
    expect(versions.get(graph.id, restored!)).toEqual(graph);
    expect(decisions).toEqual(['promoted', 'rejected', 'rolled_back']);
  } finally {
    versions.close();
  }
});
