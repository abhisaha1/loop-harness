import { it, expect } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openVersions } from './versions';
it('pins old graphs and creates a new rollback version', () => {
  const v = openVersions(':memory:');
  try {
    const g = workflow.parse({
      id: 'w',
      goal: 'goal',
      metric: { name: 'quality', direction: 'maximize' },
      status: 'active',
      schedule: { type: 'manual' },
      entry: 'a',
      nodes: [{ id: 'a', type: 'agent', provider: 'mock', instructions: 'old' }],
      edges: [],
    });
    const a = v.activate(g, undefined, true);
    const changed = workflow.parse({ ...g, nodes: [{ ...g.nodes[0], instructions: 'new' }] });
    expect(() => v.activate(changed, a, false)).toThrow();
    const b = v.activate(changed, a, true);
    expect(v.get('w', a)).toEqual(g);
    expect(() => v.activate(g, a, true)).toThrow('Stale');
    const c = v.rollback('w', a, b, true);
    expect(c).not.toBe(a);
    expect(v.head('w')).toBe(c);
    expect(v.get('w', c)).toEqual(g);
    expect(v.get('other', a)).toBeUndefined();
  } finally {
    v.close();
  }
});
