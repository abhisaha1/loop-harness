import { expect, test } from 'vitest';
import { runEvolutionDemo } from './evolution-demo';

test('automates promotion, rejection, and rollback with isolated fixtures', async () => {
  await expect(runEvolutionDemo()).resolves.toEqual({
    steps: { original: 3, promoted: 4, restored: 3 },
    decisions: [
      { decision: 'promoted', baseline: 70, candidate: 100 },
      { decision: 'rejected', baseline: 100, candidate: 70 },
      { decision: 'rolled_back', baseline: 70, candidate: 20 },
    ],
  });
});
