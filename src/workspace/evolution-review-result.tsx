import { useState } from 'react';
import { Button } from '../components/ui/button';
import type { SavedRecordedReview } from '../evolution-review';
import type { Comparison, ReplayGrade } from '../improvements/results';
import type { RunReceipt } from './run-api';
import { ImprovementSuggestion } from './improvement-suggestion';

export function ReviewResult({
  review,
  currentVersion,
  busy,
  regressions,
  test,
  saveDraft,
  decide,
}: {
  review: SavedRecordedReview;
  currentVersion: string;
  busy: boolean;
  regressions: RunReceipt[];
  test: (id: string, inputs: { target: string; regression: string }) => void;
  saveDraft: () => void;
  decide: (accept: boolean) => void;
}) {
  const [targetInput, setTargetInput] = useState('');
  const [regressionInput, setRegressionInput] = useState('');
  const [picked, setPicked] = useState(review.test?.regression.runId ?? '');
  const selectedRegression =
    regressions.find(({ id }) => id === picked)?.id ?? regressions[0]?.id ?? '';
  const suggestion = review.recommendation;
  const needsAccess = Boolean(suggestion?.preview.requirement);
  const oldEvidence = Boolean(suggestion && !suggestion.evidenceContext);
  const current = review.version === currentVersion;

  return (
    <article className="mt-4 space-y-4 border-t border-border pt-3" aria-live="polite">
      <section className="space-y-2">
        <h4 className="font-semibold">{suggestion ? 'Proposed change' : 'No change proposed'}</h4>
        <p>{review.reason}</p>
        {suggestion && <ImprovementSuggestion suggestion={suggestion} />}
      </section>
      {suggestion && !needsAccess && (
        <section className="space-y-3 border-t border-border pt-3">
          <h4 className="font-semibold">Replay comparison</h4>
          {review.test && (
            <>
              <p className={review.test.passed ? 'text-emerald-400' : 'text-amber-300'}>
                {review.test.passed
                  ? 'Both replay checks passed.'
                  : 'The change did not pass both replay checks.'}
              </p>
              <ReplayCase title="Selected run" result={review.test.case} />
              <ReplayCase title="Regression run" result={review.test.regression} />
            </>
          )}
          {!review.decision && current && !oldEvidence && (
            <>
              {regressions.length ? (
                <label className="block space-y-1 text-xs text-muted">
                  <span>Known-good run of this version</span>
                  <select
                    value={selectedRegression}
                    disabled={busy}
                    onChange={(event) => setPicked(event.target.value)}
                    className="block w-full rounded border border-border bg-background p-2 text-sm text-foreground"
                  >
                    {regressions.map((run) => (
                      <option key={run.id} value={run.id}>
                        {run.id.slice(0, 8)} · {new Date(run.startedAt).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="text-muted">
                  A separate successful run of this workflow version is needed for the regression
                  check.
                </p>
              )}
              {regressions.length > 0 && (
                <details className="space-y-2 text-sm text-muted">
                  <summary className="cursor-pointer">Replay inputs</summary>
                  <p>
                    Set case-specific inputs to reproduce text or skill failures. Empty fields use
                    the workflow evaluation input.
                  </p>
                  <label className="block">
                    Selected run input
                    <textarea
                      className="mt-1 block w-full rounded border border-border bg-background p-2"
                      value={targetInput}
                      disabled={busy}
                      maxLength={3800}
                      onChange={(event) => setTargetInput(event.target.value)}
                    />
                  </label>
                  <label className="block">
                    Regression run input
                    <textarea
                      className="mt-1 block w-full rounded border border-border bg-background p-2"
                      value={regressionInput}
                      disabled={busy}
                      maxLength={3800}
                      onChange={(event) => setRegressionInput(event.target.value)}
                    />
                  </label>
                </details>
              )}
              <Button
                size="sm"
                type="button"
                variant="outline"
                disabled={busy || !selectedRegression}
                onClick={() =>
                  test(selectedRegression, { target: targetInput, regression: regressionInput })
                }
              >
                Test change
              </Button>
            </>
          )}
        </section>
      )}
      {review.decision ? (
        <p role="status">
          {review.decision.choice === 'yes'
            ? 'Applied as version ' + review.decision.version?.slice(0, 8)
            : 'Suggestion dismissed.'}
        </p>
      ) : suggestion && current ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {oldEvidence && (
            <p className="basis-full text-muted">
              Analyze the run again to refresh this suggestion.
            </p>
          )}
          {!needsAccess && (
            <Button
              size="sm"
              type="button"
              disabled={busy || oldEvidence || !review.test?.passed}
              onClick={() => decide(true)}
            >
              Apply tested change
            </Button>
          )}
          {!needsAccess && !oldEvidence && !review.test?.passed && (
            <Button size="sm" type="button" variant="outline" disabled={busy} onClick={saveDraft}>
              Save draft copy
            </Button>
          )}
          <Button
            size="sm"
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => decide(false)}
          >
            Dismiss
          </Button>
        </div>
      ) : suggestion ? (
        <p className="text-muted">This proposal belongs to an older workflow version.</p>
      ) : null}
    </article>
  );
}

function ReplayCase({ title, result }: { title: string; result: Comparison }) {
  return (
    <div className="space-y-2 rounded border border-border p-3">
      <p className="font-medium">
        {title} · {result.runId.slice(0, 8)}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Grade label="Before" grade={result.before} />
        <Grade label="After" grade={result.after} />
      </div>
    </div>
  );
}

function Grade({ label, grade }: { label: string; grade: ReplayGrade }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p>
        {grade.score}/100 · {grade.passed ? 'Pass' : 'Fail'} · {grade.steps} steps
      </p>
      <p className="break-words text-xs text-muted">{grade.reason}</p>
    </div>
  );
}
