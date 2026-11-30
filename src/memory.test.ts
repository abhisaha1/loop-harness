import { it, expect } from 'vitest';
import { openMemory } from './memory';
it('scopes search, preserves provenance and prunes explicitly', () => {
  const m = openMemory(':memory:');
  try {
    m.add('a', 'run1', 'agent evaluation', 1);
    m.add('b', 'run2', 'agent evaluation', 1);
    expect(m.search('a', 'agent')).toHaveLength(1);
    expect(m.search('a', 'agent')[0].source).toBe('run1');
    expect(m.search('a', '" OR *')).toEqual([]);
    m.prune('a', 2);
    expect(m.search('a', 'agent')).toEqual([]);
    expect(m.search('b', 'agent')).toHaveLength(1);
  } finally {
    m.close();
  }
});
