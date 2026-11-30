import { Activity, CheckCircle2, Circle, CircleX, GitBranch, LoaderCircle } from 'lucide-react';
import type { HandoffReceipt, RunReceipt } from './run-api';

export function HandoffsView({ items, runs }: { items: HandoffReceipt[]; runs: RunReceipt[] }) {
  const grouped = items.reduce<Map<string, HandoffReceipt[]>>((groups, handoff) => {
    groups.set(handoff.run, [...(groups.get(handoff.run) ?? []), handoff]);
    return groups;
  }, new Map());
  return (
    <div className="space-y-3 p-4">
      <p className="text-xs text-muted">
        Handoffs are summaries from workflow steps, grouped by the run they came from. Later Agent
        steps can use earlier step summaries and artifacts as context.
      </p>
      {items.length ? (
        [...grouped].reverse().map(([runId, handoffs]) => {
          const run = runs.find((item) => item.id === runId);
          const isRunning = run?.state === 'running';
          const isFailed = run?.state === 'blocked' || run?.state === 'failed';
          const isDone = run?.state === 'succeeded';
          const RunIcon = isRunning
            ? LoaderCircle
            : isFailed
              ? CircleX
              : isDone
                ? CheckCircle2
                : Circle;
          const stateColor = isFailed
            ? 'text-rose-400'
            : isDone
              ? 'text-emerald-400'
              : isRunning
                ? 'text-sky-400'
                : 'text-muted';
          return (
            <section key={runId} className="overflow-hidden rounded-lg border border-border">
              <header className="flex items-center gap-2 bg-sidebar px-3 py-2.5 text-xs">
                <RunIcon size={15} className={stateColor + (isRunning ? ' animate-spin' : '')} />
                <Activity size={14} className="text-violet-300" />
                <strong>Run {runId.slice(0, 8)}</strong>
                <span className={'ml-auto capitalize ' + stateColor}>
                  {run?.state ?? 'recorded'}
                </span>
                {run && (
                  <time className="text-muted">{new Date(run.startedAt).toLocaleString()}</time>
                )}
              </header>
              <div className="space-y-2 p-3">
                {handoffs.map((handoff, index) => (
                  <article
                    key={`${handoff.job}-${index}`}
                    className="rounded border border-border p-3 text-xs"
                  >
                    <div className="flex items-center gap-2 font-medium">
                      <GitBranch size={13} className="text-violet-300" />
                      <span>Step {index + 1}</span>
                      <span className="font-mono text-muted">{handoff.job}</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-muted">
                      {handoff.summary}
                    </p>
                    {handoff.nextActions.length > 0 && (
                      <p className="mt-2">Next: {handoff.nextActions.join(' · ')}</p>
                    )}
                    {handoff.questions.length > 0 && (
                      <p className="mt-1">Questions: {handoff.questions.join(' · ')}</p>
                    )}
                    {handoff.artifactIds.map((id) => (
                      <p key={id} className="mt-1 text-muted">
                        Artifact {id.slice(0, 8)}
                      </p>
                    ))}
                  </article>
                ))}
              </div>
            </section>
          );
        })
      ) : (
        <p className="text-xs text-muted">
          No handoffs yet. Run this workflow to save each step’s summary and artifact references
          here.
        </p>
      )}
    </div>
  );
}
