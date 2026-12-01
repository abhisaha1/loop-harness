import { useEffect, useRef } from 'react';
import { Button } from '../components/ui/button';
import { RuntimeInstaller } from './runtime-installer';
import { StepHistory } from './step-history';
import type { RunReceipt, StepReceipt } from './run-api';

export function RunPanel({
  run,
  events,
  filter,
  clearFilter,
}: {
  run: RunReceipt | null;
  events: StepReceipt[];
  filter?: string;
  clearFilter: () => void;
}) {
  const error = useRef<HTMLDivElement>(null);
  const failure = [...events]
    .reverse()
    .find(
      (event) =>
        ['failed', 'blocked'].includes(event.state) && (!filter || filter === event.nodeId),
    );
  const visible = filter ? events.filter((event) => event.nodeId === filter) : events;
  useEffect(() => {
    if (filter && failure) error.current?.scrollIntoView({ block: 'nearest' });
  }, [filter, failure?.occurredAt]);

  if (!run)
    return (
      <p className="p-4 text-sm text-muted">
        No runs yet. Start the workflow to see its steps here.
      </p>
    );
  return (
    <section className="space-y-3 p-4 text-sm">
      {filter && (
        <p className="flex items-center justify-between gap-2">
          <span className="font-medium">{filter}</span>
          <Button size="sm" variant="ghost" onClick={clearFilter}>
            All steps
          </Button>
        </p>
      )}
      {(failure || run.blocker) && (
        <div
          ref={error}
          role="alert"
          className="rounded border border-red-400/40 bg-red-950/25 p-3 break-words text-red-200"
        >
          {failure?.summary || run.blocker}
        </div>
      )}
      <RuntimeInstaller />
      <StepHistory events={visible} workflowId={run.workflowId} showStep />
    </section>
  );
}
