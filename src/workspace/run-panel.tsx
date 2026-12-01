import { MissingRuntime, RuntimeInstaller } from './runtime-installer';
import type { RunReceipt, StepReceipt } from './run-api';

export function RunPanel({
  runs,
  events,
  currentRun,
}: {
  runs: RunReceipt[];
  events: StepReceipt[];
  currentRun: RunReceipt | null;
}) {
  const lastSuccess = runs.find((run) => run.state === 'succeeded');
  return (
    <section className="space-y-2 border-b border-border px-5 py-3 text-xs">
      <div className="font-medium text-foreground">Run history</div>
      <div>Current run: {currentRun?.id.slice(0, 8) ?? '—'}</div>
      <div>State: {currentRun?.state ?? 'No run yet'}</div>
      <div>Current step: {currentRun?.currentNode ?? '—'}</div>
      <div>
        Last successful:{' '}
        {lastSuccess
          ? new Date(lastSuccess.finishedAt ?? lastSuccess.updatedAt).toLocaleString()
          : '—'}
      </div>
      <div>
        Next scheduled:{' '}
        {currentRun?.nextRunAt ? new Date(currentRun.nextRunAt).toLocaleString() : 'Not scheduled'}
      </div>
      {currentRun?.blocker && <div role="alert">Blocked: {currentRun.blocker}</div>}
      <RuntimeInstaller />
      {events.map((event, index) => (
        <div key={index} className="border-t border-border pt-2">
          <strong>
            {event.nodeId} · {event.state}
          </strong>
          <div className="text-muted">{event.summary}</div>
          <MissingRuntime state={event.state} summary={event.summary} />
          {event.input !== undefined && (
            <details className="mt-2 rounded border border-border p-2">
              <summary className="cursor-pointer text-foreground">
                View provider input ({event.input.length.toLocaleString()} characters; credentials
                redacted)
              </summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-muted">
                {event.input}
              </pre>
            </details>
          )}
          {event.artifacts.map((id) => (
            <a
              className="mr-2 underline"
              key={id}
              href={
                '/api/workflows/' +
                encodeURIComponent(currentRun?.workflowId ?? '') +
                '/artifacts/' +
                encodeURIComponent(id)
              }
            >
              Download artifact
            </a>
          ))}
        </div>
      ))}
    </section>
  );
}
