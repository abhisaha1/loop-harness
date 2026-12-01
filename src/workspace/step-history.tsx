import { MissingRuntime } from './runtime-installer';
import type { StepReceipt } from './run-api';

type Props = {
  events: StepReceipt[];
  workflowId?: string;
  showStep?: boolean;
};

export function StepHistory({ events, workflowId, showStep }: Props) {
  if (!events.length)
    return <p className="text-muted">No step activity recorded for this run yet.</p>;

  return (
    <div className="space-y-3">
      {events.map((event, index) => (
        <article key={`${event.runId}-${index}`} className="border-b border-border pb-3">
          <div className="font-medium text-foreground">
            {showStep && event.nodeId + ' · '}
            {event.state}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-muted">{event.summary}</p>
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
          <time className="mt-1 block text-muted">
            {new Date(event.occurredAt).toLocaleString()}
          </time>
          {event.artifacts.map((id) => (
            <a
              key={id}
              className="mt-2 block underline"
              href={
                '/api/workflows/' +
                encodeURIComponent(workflowId ?? '') +
                '/artifacts/' +
                encodeURIComponent(id)
              }
            >
              Download artifact
            </a>
          ))}
        </article>
      ))}
    </div>
  );
}
