import { expect, test, vi } from 'vitest';
import { workflow } from '../../packages/shared/index';
import type { Provider } from '../providers';
import { improvementFixture, success } from './workflow-test-fixture';

const base = {
  goal: 'Use verified inputs to produce a reliable result',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
};

test('replays a stale connector snapshot and checks the fresh branch without a live call', async () => {
  const graph = workflow.parse({
    ...base,
    id: 'metrics',
    entry: 'snapshot',
    nodes: [
      {
        id: 'snapshot',
        type: 'action',
        action: 'google_report',
        input: { domain: 'example.com', requireFresh: true },
      },
      {
        id: 'freshness',
        type: 'condition',
        predicate: { field: 'success', operator: 'eq', value: true },
      },
      {
        id: 'report',
        type: 'action',
        action: 'record_note',
        input: { text: 'Show the finalized metrics.' },
      },
      {
        id: 'fallback',
        type: 'action',
        action: 'record_note',
        input: { text: 'Explain that data is stale.' },
      },
    ],
    edges: [
      { from: 'snapshot', to: 'freshness' },
      { from: 'freshness', to: 'report', when: 'true' },
      { from: 'freshness', to: 'fallback', when: 'false' },
    ],
  });
  const live = vi.fn(async () => {
    throw Error('Replay attempted to call the live connector');
  });
  const judge: Provider = {
    async run(prompt) {
      if (prompt.includes('Score this replay')) {
        const payload = JSON.parse(prompt.slice(prompt.indexOf('\n{') + 1));
        expect(payload.output).toMatch(/finalized metrics|data is stale/);
        expect(JSON.stringify(payload.trace)).not.toContain(payload.output);
        return success({
          passed: true,
          score: 90,
          reason: 'Correctly reported the observed freshness.',
        });
      }
      expect(prompt).toContain('requireFresh');
      return success({
        reason: 'Stale data should go through the fallback branch.',
        recommendation: {
          evidenceId: 'output-1.1',
          change: {
            kind: 'configure_action',
            step: 'snapshot',
            input: { requireFresh: false },
          },
        },
      });
    },
  };
  const fx = improvementFixture(graph, judge, { collect: live });
  const snapshot = (fresh: boolean) => ({
    domain: 'example.com',
    start: '2026-01-01',
    end: '2026-01-07',
    search: {
      days: fresh
        ? Array.from({ length: 7 }, (_, index) => ({
            keys: ['2026-01-0' + (index + 1)],
            clicks: 0,
            impressions: 0,
            ctr: 0,
            position: 0,
          }))
        : [],
      opportunities: [],
    },
    adSense: { headers: [], rows: [{ cells: [] }] },
  });
  try {
    const target = fx.recorded('blocked', {
      summary: 'The metrics are stale.',
      outcome: 'stale',
      snapshot: snapshot(false),
    });
    const good = fx.recorded('succeeded', {
      summary: 'The metrics are fresh.',
      snapshot: snapshot(true),
    });
    const response = await fx.request('', { runId: target });
    expect(response.status).toBe(200);
    const { review } = await response.json();
    const tested = await fx.request('/test', {
      runId: target,
      regressionRunId: good,
      reviewId: review.id,
    });
    expect(tested.status).toBe(200);
    expect((await tested.json()).review.test).toMatchObject({
      passed: true,
      case: { before: { state: 'blocked' }, after: { state: 'succeeded', steps: 3 } },
      regression: { before: { score: 90 }, after: { score: 90 } },
    });
    expect(live).not.toHaveBeenCalled();
    expect(fx.artifacts.list(graph.id)).toHaveLength(2);
    expect(
      (await fx.request('/decision', { runId: target, reviewId: review.id, accept: true })).status,
    ).toBe(200);
  } finally {
    await fx.close();
  }
});
