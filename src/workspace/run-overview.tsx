import { Button } from '../components/ui/button';
import type { RunReceipt, StepReceipt } from './run-api';
import { RunStatus, stepStates } from './run-status';

export function RunOverview({
  runs,
  run,
  events,
  selectRun,
  selectStep,
  viewError,
  improveRun,
}: {
  runs: RunReceipt[];
  run: RunReceipt | null;
  events: StepReceipt[];
  selectRun: (id: string) => void;
  selectStep: (id: string) => void;
  viewError: (id: string) => void;
  improveRun?: () => void;
}) {
  const steps = stepStates(run, events);
  const failure = [...events]
    .reverse()
    .find((event) => ['failed', 'blocked'].includes(event.state));
  const recent =
    run && runs.some((item) => item.id === run.id) ? runs : run ? [run, ...runs] : runs;
  return (
    <section className="shrink-0 space-y-2 border-b border-border px-4 py-3 text-sm">
      <label className="block">
        <span className="text-xs text-muted">Run</span>
        <select
          className="mt-1 block w-full min-w-0 rounded border border-border bg-background p-2"
          value={run?.id ?? ''}
          onChange={(event) => selectRun(event.target.value)}
        >
          {!run && <option value="">No run selected</option>}
          {recent.map((item) => (
            <option key={item.id} value={item.id}>
              {item.id.slice(0, 8)} · {item.state} · {new Date(item.startedAt).toLocaleString()}
            </option>
          ))}
        </select>
      </label>
      {run && (
        <div className="flex flex-wrap items-center justify-between gap-2" role="status">
          <RunStatus state={run.state} step={run.currentNode ?? failure?.nodeId} />
          {improveRun && ['failed', 'blocked'].includes(run.state) && (
            <Button size="sm" variant="outline" onClick={improveRun}>
              Improve this run
            </Button>
          )}
          {failure && (
            <Button size="sm" variant="outline" onClick={() => viewError(failure.nodeId)}>
              View error
            </Button>
          )}
        </div>
      )}
      {steps.size > 0 && (
        <ol
          aria-label="Run steps"
          className="flex max-h-24 flex-wrap items-start gap-1 overflow-y-auto"
        >
          {[...steps].map(([id, state]) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => selectStep(id)}
                className="rounded border border-border px-2 py-1 text-xs hover:bg-accent"
              >
                <RunStatus state={state} step={id} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
