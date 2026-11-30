import type { WorkspaceState } from './use-workspace';
import { RunPanel } from './run-panel';
import { NewsroomPanel } from './newsroom-panel';

import { Terminal } from 'lucide-react';
export function ActivityPanel({
  message,
  tab,
  setTab,
  events,
  runs,
  runEvents,
  currentRun,
}: WorkspaceState) {
  return (
    <>
      <section className="min-h-28 border-t border-border">
        {message && (
          <p role="status" className="px-5 py-2 text-xs text-muted">
            {message}
          </p>
        )}
        <nav className="flex overflow-x-auto border-b border-border px-3">
          {['Logs', 'Handoffs', 'Learnings', 'Artifacts'].map((t) => (
            <button
              key={t}
              className={
                'whitespace-nowrap px-3 py-2.5 text-xs ' +
                (tab === t ? 'border-b border-primary text-foreground' : 'text-muted')
              }
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        <RunPanel runs={runs} events={runEvents} currentRun={currentRun} />
        <NewsroomPanel />
        <div className="flex items-center gap-2 px-5 py-5 text-xs text-muted">
          <Terminal size={14} />{' '}
          {tab === 'Logs' && events.length ? 'Preview receipts' : 'No records yet.'}
        </div>
        {tab === 'Logs' &&
          events.map((e, i) => (
            <div key={i} className="border-t border-border px-5 py-2 text-xs">
              <strong>
                {e.nodeId} · {e.state}
              </strong>
              <p className="mt-1 whitespace-pre-wrap break-words text-muted">{e.summary}</p>
            </div>
          ))}
      </section>
    </>
  );
}
