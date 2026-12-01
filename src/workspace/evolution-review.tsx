import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import type { SavedRecordedReview } from '../evolution-review';
import type { SavedWorkflow } from './api';
import { ReviewResult } from './evolution-review-result';

export function EvolutionReview({
  workflowId,
  version,
  onApplied,
}: {
  workflowId: string;
  version: string;
  onApplied: (workflow: SavedWorkflow) => void;
}) {
  const [review, setReview] = useState<SavedRecordedReview>();
  const [pending, setPending] = useState<'loading' | 'reviewing' | 'saving'>();
  const [error, setError] = useState('');
  const endpoint = '/api/workflows/' + encodeURIComponent(workflowId) + '/evolution/review';

  async function load(runReview: boolean) {
    setPending(runReview ? 'reviewing' : 'loading');
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: runReview ? 'POST' : 'GET',
        headers: runReview ? { 'content-type': 'application/json' } : undefined,
        body: runReview ? JSON.stringify({ version }) : undefined,
        signal: AbortSignal.timeout(65000),
      });
      const result = await response.json().catch(() => undefined);
      if (!response.ok || !result) throw Error(result?.error ?? 'Recorded-run review failed.');
      setReview(result.review ?? undefined);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Recorded-run review failed.');
    } finally {
      setPending(undefined);
    }
  }

  async function decide(accept: boolean) {
    if (!review) return;
    setPending('saving');
    setError('');
    try {
      const response = await fetch(endpoint + '/decision', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ version: review.version, reviewId: review.id, accept }),
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json().catch(() => undefined);
      if (!response.ok || !result) throw Error(result?.error ?? 'Could not save your decision.');
      setReview(result.review);
      if (result.applied) onApplied(result.applied);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save your decision.');
    } finally {
      setPending(undefined);
    }
  }

  useEffect(() => {
    void load(false);
  }, [endpoint]);

  return (
    <div>
      <h3 className="mb-2 text-base font-semibold">Recorded review</h3>
      <p className="mb-3 text-muted">
        Compare saved step inputs, outputs, and learnings from the latest successful run. Uses
        OpenCode credits and produces a suggestion for review.
      </p>
      <Button size="sm" type="button" disabled={Boolean(pending)} onClick={() => void load(true)}>
        {pending === 'reviewing' ? 'Reviewing…' : 'Analyze latest run'}
      </Button>
      {pending && (
        <p className="mt-2" role="status">
          {pending === 'loading'
            ? 'Loading the last review…'
            : pending === 'saving'
              ? 'Saving your decision…'
              : 'Reviewing the recorded evidence…'}
        </p>
      )}
      {error && (
        <p className="mt-2" role="alert">
          {error}
        </p>
      )}
      {review && (
        <ReviewResult
          review={review}
          currentVersion={version}
          busy={Boolean(pending)}
          decide={(accept) => void decide(accept)}
        />
      )}
    </div>
  );
}
