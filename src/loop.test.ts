import { it, expect } from 'vitest';
import { initialLoop, completeIteration, resumeLoop, quotaPause, loopState } from './loop';
it('stops after three non-improving iterations', () => {
  let s = initialLoop();
  for (const score of [5, 4, 5, 3]) s = completeIteration(s, score, { direction: 'maximize' }, 0);
  expect(s.reason).toBe('no_improvement');
});
it('honors iteration limit and minimization', () => {
  let s = completeIteration(initialLoop(), 5, { direction: 'minimize', maxIterations: 2 }, 0);
  s = completeIteration(s, 4, { direction: 'minimize', maxIterations: 2 }, 0);
  expect(s.best).toBe(4);
  expect(s.reason).toBe('iteration_limit');
});
it('round trips waiting state and pauses quota', () => {
  const s = completeIteration(initialLoop(), 1, { direction: 'maximize', delayMs: 100 }, 0);
  const restored = loopState.parse(JSON.parse(JSON.stringify(s)));
  expect(resumeLoop(restored, 99).status).toBe('waiting');
  expect(quotaPause(resumeLoop(restored, 100)).status).toBe('paused');
});
