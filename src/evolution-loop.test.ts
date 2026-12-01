import { expect, test } from 'vitest';
import { workflow } from '../packages/shared/index';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvolutionHistory } from './evolution-history';
import { openVersions } from './versions';
import { evolveAtBoundary, rollbackRegression } from './evolution-loop';

test('promotes an improvement, rejects a worse candidate and rolls back a regression', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'evolution-'));
  const db = join(dir, 'loop.sqlite');
  const versions = openVersions(db);
  const receipts = openEvolutionHistory(db);
  try {
    const graph = workflow.parse({
      id: 'w',
      goal: 'quality',
      metric: { name: 'quality', direction: 'maximize' },
      status: 'active',
      schedule: { type: 'manual' },
      entry: 'a',
      nodes: ['a', 'b', 'c'].map((id) => ({
        id,
        type: 'agent',
        provider: 'mock',
        instructions: 'write',
      })),
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ],
    });
    const initial = versions.activate(graph, undefined, true);

    let regression = false;
    const options: Parameters<typeof evolveAtBoundary>[0] = {
      versions,
      minimumImprovement: 1,
      validate: (g) => {
        workflow.parse(g);
      },
      record: receipts.record,
      atomic: true,
      propose: async (g, version) => ({
        baseVersion: version,
        rationale: 'add a verification job',
        entry: g.entry,
        nodes:
          version === initial
            ? [
                ...g.nodes,
                { id: 'verify', type: 'agent', provider: 'mock', instructions: 'verify' },
              ]
            : graph.nodes,
        edges: version === initial ? [...g.edges, { from: 'c', to: 'verify' }] : graph.edges,
      }),
      evaluate: async (g, fixture) => {
        expect(fixture).toBe('fixed');
        const changed = g.nodes.some((node) => node.id === 'verify');
        return { score: changed ? (regression ? 0 : 2) : 1, passed: true };
      },
    };
    const promoted = await evolveAtBoundary(options, graph.id, 'fixed', initial);
    expect(promoted).toBeDefined();
    expect(versions.head(graph.id)).toBe(promoted);
    expect(versions.get(graph.id, promoted!)?.nodes).toHaveLength(4);
    expect(await evolveAtBoundary(options, graph.id, 'fixed', promoted!)).toBeUndefined();
    regression = true;
    const restored = await rollbackRegression(options, graph.id, promoted!, initial, 'fixed');
    expect(versions.head(graph.id)).toBe(restored);
    expect(versions.get(graph.id, restored!)).toEqual(graph);
    const recorded = receipts.list(graph.id);
    expect(recorded.map(({ decision }) => decision)).toEqual([
      'rolled_back',
      'rejected',
      'promoted',
    ]);
    expect(recorded[0].promoted).toBe(restored);
    expect(recorded[2].promoted).toBe(promoted);
  } finally {
    versions.close();
    receipts.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
