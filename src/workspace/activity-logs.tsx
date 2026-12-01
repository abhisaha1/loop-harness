import { RunPanel } from './run-panel';
import { NewsroomPanel } from './newsroom-panel';
import type { RunReceipt, StepReceipt } from './run-api';

export function ActivityLogs({
  run,
  events,
  filter,
  clearFilter,
  preview,
  showNewsroom,
}: {
  run: RunReceipt | null;
  events: StepReceipt[];
  filter?: string;
  clearFilter: () => void;
  preview: { nodeId: string; state: string; summary: string }[];
  showNewsroom: boolean;
}) {
  return (
    <>
      <RunPanel run={run} events={events} filter={filter} clearFilter={clearFilter} />
      {showNewsroom && (
        <details className="border-t border-border p-3">
          <summary className="cursor-pointer text-sm">Newsroom</summary>
          <NewsroomPanel />
        </details>
      )}
      {preview.length > 0 && (
        <details className="border-t border-border px-4 py-3 text-sm">
          <summary className="cursor-pointer">Preview receipts</summary>
          {preview.map((event, index) => (
            <div key={index} className="mt-2 border-t border-border pt-2">
              <strong>
                {event.nodeId} · {event.state}
              </strong>
              <p className="mt-1 whitespace-pre-wrap break-words text-muted">{event.summary}</p>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
