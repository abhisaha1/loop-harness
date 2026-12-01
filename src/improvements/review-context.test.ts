import { expect, test, vi } from 'vitest';
import { workflow } from '../../packages/shared/index';
import type { ReviewEvidence } from '../evolution-review-evidence';
import { reviewRecordedRun } from '../evolution-review';
import type { Provider } from '../providers';
import { prepareReviewContext } from './review-context';
import { createReviewSummarizer } from './review-summarizer';
import { openReviewSummaryCache } from './review-summary-cache';

const graph = workflow.parse({
  id: 'w',
  goal: 'Assemble a verified report',
  entry: 'collect',
  status: 'active',
  schedule: { type: 'manual' },
  metric: { name: 'quality', direction: 'maximize' },
  nodes: ['collect', 'summarize'].map((id) => ({
    id,
    type: 'agent',
    provider: 'opencode',
    instructions: 'Use recorded evidence',
  })),
  edges: [{ from: 'collect', to: 'summarize' }],
});
const error = 'Connector returned status 503 after three attempts.';
const context = { clippedForReview: false, captureLimitReached: false };
const failure = { id: 'failure', step: 'collect', kind: 'failure', text: error, context };
const evidence = {
  sources: [
    failure,
    { ...failure, id: 'duplicated' },
    ...Array.from(
      { length: 60 },
      (_, i): ReviewEvidence => ({
        id: 'source-' + i,
        step: i % 2 ? 'collect' : 'summarize',
        kind: 'artifact',
        text: ('Document section ' + i + ': a unique recorded claim about a tool result. ').repeat(
          8,
        ),
        context,
      }),
    ),
  ],
  learnings: [],
};

test('bounds serialized evidence, keeps the exact failure, and skips summarization on small cases', async () => {
  const never = vi.fn();
  const compact = await prepareReviewContext(graph, 'busy', evidence, AbortSignal.timeout(1000));
  expect(JSON.stringify(compact.sources).length).toBeLessThanOrEqual(8000);
  expect(compact.sources.filter(({ text }) => text === error)).toHaveLength(1);
  expect(compact.sources[0]).toMatchObject({ id: 'failure.1', text: error, context });
  expect(compact.omittedExcerpts).toBeGreaterThan(0);
  await prepareReviewContext(
    graph,
    'small',
    { sources: [failure], learnings: [] },
    AbortSignal.timeout(1000),
    undefined,
    never,
  );
  expect(never).not.toHaveBeenCalled();
});

test('summarizes large cases once, caches by run and provider, and retains original citations', async () => {
  const cache = openReviewSummaryCache(':memory:');
  const model = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      notes: [{ text: 'Collection failed after three attempts.', evidenceIds: ['failure.1'] }],
    }),
  }));
  let identity = 'cheap-v1';
  const summarize = createReviewSummarizer(() => ({ identity, provider: { run: model } }), cache);
  const review = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      reason: 'Reduce repeated calls.',
      recommendation: {
        evidenceId: 'failure.1',
        change: {
          kind: 'update_prompt',
          step: 'collect',
          instructions: 'Stop after the first observed failure.',
        },
      },
    }),
  }));

  try {
    const analyze = (runId: string) =>
      reviewRecordedRun(
        { run: review },
        graph,
        runId,
        evidence,
        AbortSignal.timeout(1000),
        undefined,
        undefined,
        summarize,
      );
    const first = await analyze('busy');
    expect(first.recommendation?.quote).toBe(error);
    expect(review.mock.calls[0][0]).toContain('Collection failed after three attempts.');
    expect(model.mock.calls[0][0].length).toBeLessThan(21000);
    expect(model.mock.calls[0][2]).toEqual([]);
    await analyze('busy');
    expect(model).toHaveBeenCalledOnce();
    await analyze('another-run');
    identity = 'cheap-v2';
    await analyze('busy');
    expect(model).toHaveBeenCalledTimes(3);
  } finally {
    cache.close();
  }
});

test('falls back to bounded excerpts when the summary is unavailable or cites an invented ID', async () => {
  const cache = openReviewSummaryCache(':memory:');
  const model = vi
    .fn<Provider['run']>()
    .mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({ notes: [{ text: 'Invalid claim', evidenceIds: ['missing.1'] }] }),
    })
    .mockRejectedValueOnce(Error('Connection failed'));
  const summarize = createReviewSummarizer(
    () => ({ identity: 'cheap', provider: { run: model } }),
    cache,
  );
  try {
    for (const id of ['a', 'b']) {
      const result = await prepareReviewContext(
        graph,
        id,
        evidence,
        AbortSignal.timeout(1000),
        undefined,
        summarize,
      );
      expect(result).not.toHaveProperty('summary');
      expect(result.sources[0].text).toBe(error);
      expect(JSON.stringify(result.sources).length).toBeLessThanOrEqual(8000);
    }
    expect(model).toHaveBeenCalledTimes(2);
  } finally {
    cache.close();
  }
});
