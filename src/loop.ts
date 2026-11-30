import { z } from 'zod';
const policy = z.object({
  maxIterations: z.number().int().positive().max(1000).default(10),
  maxStale: z.number().int().positive().default(3),
  delayMs: z.number().int().nonnegative().default(0),
  direction: z.enum(['maximize', 'minimize']),
});
export const loopState = z.object({
  iteration: z.number().int().nonnegative(),
  stale: z.number().int().nonnegative(),
  best: z.number().finite().optional(),
  status: z.enum(['ready', 'waiting', 'paused', 'stopped']),
  resumeAt: z.number().int().optional(),
  reason: z.string().optional(),
});
export type LoopState = z.infer<typeof loopState>;
export function initialLoop(): LoopState {
  return { iteration: 0, stale: 0, status: 'ready' };
}
export function completeIteration(
  raw: LoopState,
  score: number,
  config: z.input<typeof policy>,
  now: number,
): LoopState {
  const s = loopState.parse(raw),
    p = policy.parse(config);
  if (s.status !== 'ready') throw new Error('Loop not ready');
  if (!Number.isFinite(score)) throw new Error('Invalid score');
  const improved =
    s.best === undefined || (p.direction === 'maximize' ? score > s.best : score < s.best);
  const next: LoopState = {
    iteration: s.iteration + 1,
    stale: improved ? 0 : s.stale + 1,
    best: improved ? score : s.best,
    status: 'ready',
  };
  if (next.iteration >= p.maxIterations)
    return { ...next, status: 'stopped', reason: 'iteration_limit' };
  if (next.stale >= p.maxStale) return { ...next, status: 'stopped', reason: 'no_improvement' };
  return p.delayMs ? { ...next, status: 'waiting', resumeAt: now + p.delayMs } : next;
}
export function resumeLoop(raw: LoopState, now: number): LoopState {
  const s = loopState.parse(raw);
  return s.status === 'waiting' && s.resumeAt !== undefined && now >= s.resumeAt
    ? { ...s, status: 'ready', resumeAt: undefined }
    : s;
}
export function quotaPause(s: LoopState): LoopState {
  return s.status === 'ready' ? { ...s, status: 'paused', reason: 'quota' } : s;
}
