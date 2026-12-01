import { useId, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import type { RecordedRunReview } from '../evolution-review';

export function EvolutionReview({ workflowId, version }: { workflowId: string; version: string }) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState<RecordedRunReview>();
  const [pending, setPending] = useState<'loading' | 'reviewing'>();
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

  return (
    <div className="my-2">
      <Button
        size="sm"
        variant="outline"
        type="button"
        onClick={() => {
          dialog.current?.showModal();
          void load(false);
        }}
      >
        Review recorded run
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-auto max-h-[85dvh] w-11/12 max-w-3xl overflow-y-auto rounded-lg border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/60"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={title} className="text-base font-semibold">
            Review recorded run
          </h2>
          <form method="dialog">
            <Button size="sm" type="submit" variant="outline">
              Close
            </Button>
          </form>
        </div>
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
              : 'Reviewing the recorded evidence…'}
          </p>
        )}
        {error && (
          <p className="mt-2" role="alert">
            {error}
          </p>
        )}
        {review && <ReviewResult review={review} />}
      </dialog>
    </div>
  );
}

function ReviewResult({ review }: { review: RecordedRunReview }) {
  const suggestion = review.recommendation;
  return (
    <article className="mt-4 space-y-3 border-t border-border pt-3" aria-live="polite">
      <p className="font-medium">
        Run {review.runId.slice(0, 8)} · {suggestion ? 'Suggested change' : 'No change suggested'}
      </p>
      <p>{review.reason}</p>
      {suggestion && (
        <>
          <div className="space-y-1">
            <p className="text-muted">
              {suggestion.evidenceStep} · {suggestion.evidenceKind}
            </p>
            <blockquote className="whitespace-pre-wrap border-l border-border pl-2">
              {suggestion.quote}
            </blockquote>
          </div>
          <p className="font-medium">Step {suggestion.step}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['Current instructions', suggestion.currentInstructions],
              ['Suggested instructions', suggestion.instructions],
            ].map(([label, text]) => (
              <div key={label} className="min-w-0 rounded border border-border p-3">
                <p className="mb-2 font-medium">{label}</p>
                <p className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-muted">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </article>
  );
}
