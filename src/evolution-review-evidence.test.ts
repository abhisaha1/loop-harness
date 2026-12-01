import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import type { openArtifacts } from './artifacts';
import { reviewRecordedRun } from './evolution-review';
import { recordedReviewEvidence, reviewExcerpts } from './evolution-review-evidence';
import type { Provider } from './providers';

const graph = workflow.parse({
  id: 'w',
  goal: 'Summarize research',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  nodes: [{ id: 'research', type: 'agent', provider: 'opencode', instructions: 'Gather sources' }],
  edges: [],
  entry: 'research',
});

test('preserves recorded output beyond the previous review cutoff and marks a reached capture limit', async () => {
  const part = 'An article report with context. ';
  const tail = 'The saved output continues beyond the old review limit.';
  const summary = part.repeat(60) + tail;
  const artifacts = { get: vi.fn() } as unknown as ReturnType<typeof openArtifacts>;
  const evidence = recordedReviewEvidence(
    graph.id,
    'run',
    [
      {
        runId: 'run',
        nodeId: 'research',
        state: 'succeeded',
        summary,
        occurredAt: 1,
        artifacts: [],
      },
    ],
    artifacts,
  );
  const excerpt = reviewExcerpts(evidence.sources).find((item) => item.text.includes(tail));
  expect(excerpt?.context).toEqual({ clippedForReview: false, captureLimitReached: false });
  expect(summary).toContain(excerpt?.text);
  const run = vi
    .fn<Provider['run']>()
    .mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({
        reason: 'Potential improvement',
        recommendation: {
          change: {
            kind: 'update_prompt',
            step: 'research',
            instructions: 'Gather and verify sources',
          },
          evidenceId: 'made-up',
        },
      }),
    })
    .mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({
        reason: 'Potential improvement',
        recommendation: {
          change: {
            kind: 'update_prompt',
            step: 'research',
            instructions: 'Gather and verify sources',
          },
          evidenceId: excerpt?.id,
          quote: 'An inaccurate quote that must be ignored',
        },
      }),
    });
  await expect(
    reviewRecordedRun({ run }, graph, 'run', evidence, AbortSignal.timeout(1000)),
  ).resolves.toMatchObject({
    recommendation: { quote: excerpt?.text, evidenceContext: excerpt?.context },
  });
  expect(run).toHaveBeenCalledTimes(2);
  expect(run.mock.calls[0][0]).toContain('cannot establish that the original output ended there');
  const capped = recordedReviewEvidence(
    graph.id,
    'run',
    [
      {
        runId: 'run',
        nodeId: 'research',
        state: 'succeeded',
        summary: 'x'.repeat(4000),
        occurredAt: 1,
        artifacts: [],
      },
    ],
    artifacts,
  );
  expect(capped.sources[0].context.captureLimitReached).toBe(true);
});
