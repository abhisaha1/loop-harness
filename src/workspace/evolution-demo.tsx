import { useId, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import type { runEvolutionDemo } from '../evolution-demo';

type Demo = Awaited<ReturnType<typeof runEvolutionDemo>>;
const labels: Record<string, string> = {
  promoted: 'Promoted a better workflow',
  rejected: 'Rejected an inferior change',
  rolled_back: 'Rolled back a regression',
};

export function EvolutionDemo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [result, setResult] = useState<Demo>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (!dialog.current?.open) dialog.current?.showModal();
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const response = await fetch('/api/runtime/evolution-demo', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json().catch(() => undefined);
      if (response.status === 401) throw Error('Your session expired. Reload and sign in again.');
      if (!response.ok || !data) throw Error(data?.error ?? 'The demo could not finish.');
      setResult(data);
    } catch (problem) {
      setError(
        problem instanceof DOMException && problem.name === 'TimeoutError'
          ? 'The demo did not respond in time. Try again.'
          : problem instanceof Error
            ? problem.message
            : 'The demo could not finish.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="my-2 space-y-2 border-b border-border pb-2">
      <Button size="sm" variant="outline" type="button" disabled={busy} onClick={() => void run()}>
        {busy ? 'Running demo…' : 'Run evolution demo'}
      </Button>
      <p className="text-muted">Uses a sample workflow and a mock provider. No credits required.</p>
      {result && <p className="text-emerald-400">Demo passed</p>}
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        className="m-auto w-11/12 max-w-md max-h-[85dvh] overflow-y-auto rounded-lg border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/60"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={heading} className="text-base font-semibold">
            Evolution demo
          </h2>
          <form method="dialog">
            <Button size="sm" variant="outline" type="submit">
              Close
            </Button>
          </form>
        </div>
        {busy && <p role="status">Running the sample workflow…</p>}
        {error && (
          <div className="space-y-2">
            <p role="alert">{error}</p>
            <Button size="sm" variant="outline" type="button" onClick={() => void run()}>
              Try again
            </Button>
          </div>
        )}
        {result && (
          <div role="status" className="space-y-3">
            <p>
              Workflow steps {result.steps.original} → {result.steps.promoted} →{' '}
              {result.steps.restored}
            </p>
            <ol className="space-y-2">
              {result.decisions.map((event) => (
                <li key={event.decision} className="rounded border border-border p-2">
                  <strong className="block">{labels[event.decision] ?? event.decision}</strong>
                  <span className="text-muted">
                    Baseline {event.baseline}/100 · Candidate {event.candidate}/100
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </dialog>
    </div>
  );
}
