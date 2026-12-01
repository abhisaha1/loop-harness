import { Button } from '../components/ui/button';
import type { SavedRecordedReview } from '../evolution-review';

export function ReviewResult({
  review,
  currentVersion,
  busy,
  decide,
}: {
  review: SavedRecordedReview;
  currentVersion: string;
  busy: boolean;
  decide: (accept: boolean) => void;
}) {
  const suggestion = review.recommendation;
  const oldEvidence = Boolean(suggestion && !suggestion.evidenceContext);
  return (
    <article className="mt-4 space-y-3 border-t border-border pt-3" aria-live="polite">
      <p className="font-medium">
        Run {review.runId.slice(0, 8)} · {suggestion ? 'Suggested change' : 'No change suggested'}
      </p>
      <p>{review.reason}</p>
      {suggestion && <Suggestion suggestion={suggestion} />}
      {review.decision ? (
        <p role="status">
          {review.decision.choice === 'yes'
            ? 'Applied and active as version ' + review.decision.version?.slice(0, 8)
            : 'Suggestion dismissed.'}
        </p>
      ) : suggestion && review.version === currentVersion ? (
        <div className="space-y-2 border-t border-border pt-3">
          {oldEvidence ? (
            <p>
              This review used the older evidence view. Analyze the run again before applying it.
            </p>
          ) : (
            <p>Apply this suggestion and activate a new version of this workflow?</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              type="button"
              disabled={busy || oldEvidence}
              onClick={() => decide(true)}
            >
              Yes, apply
            </Button>
            <Button
              size="sm"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => decide(false)}
            >
              No, dismiss
            </Button>
          </div>
        </div>
      ) : suggestion ? (
        <p>This suggestion is for an older version. Analyze the current version to continue.</p>
      ) : null}
    </article>
  );
}

function Suggestion({
  suggestion,
}: {
  suggestion: NonNullable<SavedRecordedReview['recommendation']>;
}) {
  const { change, preview } = suggestion;
  const title =
    change.kind === 'add_step'
      ? 'Add step ' + change.step + ' after ' + change.after
      : change.kind === 'delete_step'
        ? 'Delete step ' + change.step
        : 'Update prompt for ' + change.step;
  return (
    <>
      <div className="space-y-1">
        <p className="text-muted">
          {suggestion.evidenceStep} · {suggestion.evidenceKind}
        </p>
        <blockquote className="whitespace-pre-wrap border-l border-border pl-2">
          {suggestion.quote}
        </blockquote>
        {suggestion.evidenceContext?.clippedForReview && (
          <p className="text-muted">The reviewer saw excerpts of this record.</p>
        )}
        {suggestion.evidenceContext?.captureLimitReached && (
          <p className="text-muted">
            This record reached its capture limit. Later output may be missing.
          </p>
        )}
      </div>
      <p className="font-medium">{title}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          ['Current instructions', preview.currentInstructions],
          ['Suggested instructions', preview.instructions],
        ].map(
          ([label, text]) =>
            text && (
              <div key={label} className="min-w-0 rounded border border-border p-3">
                <p className="mb-2 font-medium">{label}</p>
                <p className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-muted">
                  {text}
                </p>
              </div>
            ),
        )}
      </div>
      {(preview.entry || preview.addedEdges.length > 0 || preview.removedEdges.length > 0) && (
        <ul className="space-y-1 text-muted">
          {preview.entry && <li>Start at {preview.entry}</li>}
          {preview.removedEdges.map((edge) => (
            <li key={'remove:' + edge.from + edge.when + edge.to}>
              Remove connection {edge.from} → {edge.to}
              {edge.when === 'always' ? '' : ' (' + edge.when + ')'}
            </li>
          ))}
          {preview.addedEdges.map((edge) => (
            <li key={'add:' + edge.from + edge.when + edge.to}>
              Add connection {edge.from} → {edge.to}
              {edge.when === 'always' ? '' : ' (' + edge.when + ')'}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
