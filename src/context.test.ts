import { it, expect } from 'vitest';
import { buildContext } from './context';
it('prioritizes objective and instructions and bounds estimated usage', () => {
  const c = buildContext(
    {
      goal: 'goal',
      instructions: 'instructions',
      handoff: 'x'.repeat(50000),
      learning: [{ id: 'l', text: 'learning' }],
    },
    256,
  );
  expect(c.prompt).toContain('goal');
  expect(c.prompt).toContain('instructions');
  expect(c.estimatedTokens).toBeLessThanOrEqual(256);
  expect(c.omitted).toContain('l');
  expect(c.hardLimitEnforced).toBe(false);
});
