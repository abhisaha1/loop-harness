import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import type { SavedRecordedReview } from '../evolution-review';
import type { SavedWorkflow } from './api';
import type { RunReceipt } from './run-api';
import { ReviewResult } from './evolution-review-result';

export function EvolutionReview({
  run,
  runs,
  version,
  onApplied,
}: {
  run: RunReceipt;
  runs: RunReceipt[];
  version: string;
  onApplied: (workflow: SavedWorkflow) => void;
}) {
  const [review, setReview] = useState<SavedRecordedReview>();
  const [pending, setPending] = useState<'loading' | 'reviewing' | 'testing' | 'saving'>();
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<SavedWorkflow>();
  const endpoint = '/api/workflows/' + encodeURIComponent(run.workflowId) + '/evolution/review';
  const query = '?' + new URLSearchParams({ runId: run.id, version: run.version });
  const editable =
    run.source === 'native' &&
    version === run.version &&
    ['succeeded', 'blocked', 'failed'].includes(run.state);
  const regressions = runs.filter(
    (item) =>
      item.source === 'native' &&
      item.id !== run.id &&
      item.version === run.version &&
      item.state === 'succeeded',
  );

  async function request(activity: NonNullable<typeof pending>, path: string, input?: object) {
    setPending(activity);
    setError('');
    try {
      const response = await fetch(
        endpoint + path,
        input
          ? {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ version: run.version, runId: run.id, ...input }),
              signal: AbortSignal.timeout(activity === 'testing' ? 185000 : 65000),
            }
          : { signal: AbortSignal.timeout(10000) },
      );
      const result = await response.json().catch(() => undefined);
      if (!response.ok || !result) throw Error(result?.error ?? 'Improvement request failed.');
      if (result.draft) setDraft(result.draft);
      else setReview(result.review ?? undefined);
      if (result.applied) onApplied(result.applied);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Improvement request failed.');
      if (activity === 'testing')
        setReview((current) => current && { ...current, test: undefined });
    } finally {
      setPending(undefined);
    }
  }

  useEffect(() => {
    void request('loading', query);
  }, [endpoint, query]);

  return (
    <div className="px-4 py-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Run improvements</h3>
        <Button
          size="sm"
          type="button"
          disabled={!editable || Boolean(pending)}
          onClick={() => void request('reviewing', '', {})}
        >
          Analyze this run
        </Button>
      </div>
      {!editable && !review && (
        <p className="mt-2 text-muted">Select a finished run of the current workflow version.</p>
      )}
      {editable && (
        <p className="mt-2 text-xs text-muted">Analysis and replay use your configured models.</p>
      )}
      {pending && (
        <p className="mt-2 text-muted" role="status">
          {
            {
              loading: 'Loading the saved proposal…',
              reviewing: 'Analyzing this run…',
              testing: 'Replaying the baseline and candidate…',
              saving: 'Saving the decision…',
            }[pending]
          }
        </p>
      )}
      {error && (
        <p className="mt-2 text-amber-300" role="alert">
          {error}
        </p>
      )}
      {draft && (
        <a
          className="mt-2 inline-block text-primary underline"
          href={'/workflows/' + encodeURIComponent(draft.graph.id)}
        >
          Open the saved draft copy
        </a>
      )}
      {review && (
        <ReviewResult
          key={review.id}
          review={review}
          currentVersion={version}
          regressions={regressions}
          busy={Boolean(pending)}
          test={(regressionRunId, inputs) =>
            void request('testing', '/test', { reviewId: review.id, regressionRunId, inputs })
          }
          saveDraft={() => void request('saving', '/draft', { reviewId: review.id })}
          decide={(accept) => void request('saving', '/decision', { reviewId: review.id, accept })}
        />
      )}
    </div>
  );
}
