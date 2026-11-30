import { test, expect } from 'vitest';
import { openScheduler } from './scheduler';
test('one slot, timer release, fairness and pause', () => {
  const s = openScheduler(':memory:');
  try {
    s.register('a');
    s.register('b');
    const a = s.enqueue('a', 0);
    const b = s.enqueue('b', 1);
    const first = s.claim(1)!;
    expect(first.id).toBe(a);
    expect(s.claim(1)).toBeUndefined();
    expect(s.transition(a, first.lease, 'waiting', 10)).toBe(true);
    const second = s.claim(2)!;
    expect(second.id).toBe(b);
    s.transition(b, second.lease, 'succeeded');
    s.pause('a', true);
    expect(s.claim(11)).toBeUndefined();
    s.pause('a', false);
    expect(s.claim(11)?.id).toBe(a);
  } finally {
    s.close();
  }
});
test('expired lease blocks instead of replaying', () => {
  const s = openScheduler(':memory:');
  try {
    s.register('a');
    const id = s.enqueue('a', 0);
    s.claim(0, 5);
    expect(s.claim(6)).toBeUndefined();
    expect(s.get(id)?.state).toBe('blocked');
  } finally {
    s.close();
  }
});
