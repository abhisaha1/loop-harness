import { useState } from 'react';
import { Button } from '../components/ui/button';
import type { runEvolutionDemo } from '../evolution-demo';

type Demo = Awaited<ReturnType<typeof runEvolutionDemo>>;
const labels: Record<string, string> = {
  promoted: 'Promoted a better workflow',
  rejected: 'Rejected an inferior change',
  rolled_back: 'Rolled back a regression',
};

export function EvolutionDemo() {
  const [result, setResult] = useState<Demo>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const response = await fetch('/api/runtime/evolution-demo', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? 'The demo could not finish.');
      setResult(data);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The demo could not finish.');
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
      {error && <p role="alert">{error}</p>}
      {result && (
        <div role="status" className="space-y-1">
          <div>
            Workflow steps {result.steps.original} → {result.steps.promoted} →{' '}
            {result.steps.restored}
          </div>
          <ol className="space-y-1">
            {result.decisions.map((event) => (
              <li key={event.decision}>
                <strong>{labels[event.decision] ?? event.decision}</strong>
                {' · '}Baseline {event.baseline}/100 · Candidate {event.candidate}/100
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
