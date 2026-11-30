import { expect, test } from 'vitest';
import { jobResult } from './results';

const base = {
  status: 'success',
  artifacts: [],
  freshness: { status: 'unknown' },
  outcome: { status: 'none' },
};
test('successful Newsroom run can intentionally publish nothing', () => {
  const result = jobResult.parse({
    ...base,
    freshness: { status: 'fresh', observedFrom: '2026-11-29T00:00:00Z' },
    outcome: { status: 'skipped', reason: 'No sufficiently relevant story' },
  });
  expect(result.status).toBe('success');
  expect(result.outcome.status).toBe('skipped');
});
test('successful metrics collection can return stale observations', () => {
  const result = jobResult.parse({
    ...base,
    freshness: {
      status: 'stale',
      observedFrom: '2026-11-01T00:00:00Z',
      observedUntil: '2026-11-07T23:59:59Z',
      collectedAt: '2026-11-30T00:00:00Z',
    },
    outcome: { status: 'held', reason: 'Analytics data outside allowed window' },
  });
  expect(result.status).toBe('success');
  expect(result.freshness.status).toBe('stale');
  expect(result.outcome.status).toBe('held');
});
test('refuses fabricated publication and ambiguous holds', () => {
  expect(() =>
    jobResult.parse({
      ...base,
      outcome: { status: 'published' },
    }),
  ).toThrow();
  expect(() =>
    jobResult.parse({
      ...base,
      outcome: { status: 'held' },
    }),
  ).toThrow();
  expect(() =>
    jobResult.parse({
      ...base,
      freshness: {
        status: 'stale',
        observedFrom: '2026-11-30T00:00:00Z',
        observedUntil: '2026-11-01T00:00:00Z',
      },
    }),
  ).toThrow();
});
