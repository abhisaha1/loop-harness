import { useEffect, useState } from 'react';
import { EvolutionReview } from './evolution-review';
import { EvolutionControls } from './evolution-controls';

type Event = {
  id: number;
  version: string;
  decision: string;
  promoted: string | null;
  payload: string;
  created: number;
};

function scores(payload: string) {
  try {
    return JSON.parse(payload) as {
      before?: { score: number; passed: boolean };
      after?: { score: number; passed: boolean };
      reason?: string;
      phase?: string;
      runId?: string;
      evidence?: {
        learningId: string;
        runId: string;
        step?: string;
        source?: 'run' | 'fixture_replay';
        quote?: string;
        reason?: string;
      };
    } | null;
  } catch {
    return null;
  }
}

export function EvolutionPanel({ workflowId, version }: { workflowId: string; version: string }) {
  const [events, setEvents] = useState<Event[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch(
          '/api/workflows/' + encodeURIComponent(workflowId) + '/evolution',
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) throw Error('History unavailable');
        const rows: Event[] = await response.json();
        if (!cancelled) {
          setEvents(rows);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [workflowId]);
  const latest = events.find((event) => event.promoted);
  return (
    <section className="max-h-[min(14rem,30dvh)] shrink-0 overflow-auto border-t border-border px-4 py-3 text-xs">
      <details>
        <summary className="cursor-pointer font-medium text-foreground">
          Evolution · {events.length} recorded experiments
        </summary>
        <EvolutionReview workflowId={workflowId} version={version} />
        <EvolutionControls workflowId={workflowId} />
        {error && <p role="alert">Evolution history unavailable.</p>}
        {!error && !events.length && <p>No experiments recorded yet.</p>}
        {latest?.version === version && latest.promoted !== version && (
          <p role="status">A newer version was activated. Reload the workflow before editing.</p>
        )}
        {events.map((event) => {
          const result = scores(event.payload);
          return (
            <article key={event.id} className="mt-2 space-y-1 border-t border-border pt-2">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{event.decision.replaceAll('_', ' ')}</strong>
                <span>{new Date(event.created).toLocaleString()}</span>
              </div>
              <div>
                Version {event.version.slice(0, 8)}
                {event.promoted ? ' → ' + event.promoted.slice(0, 8) : ''}
              </div>
              {result?.before && result.after && (
                <div>
                  Baseline {result.before.score}/100 · Candidate {result.after.score}/100
                  {' · Checks: '}
                  {result.after.passed ? 'passed' : 'failed'}
                </div>
              )}
              {result?.evidence && (
                <div className="text-muted">
                  Learning {result.evidence.learningId.slice(0, 8)} · Run{' '}
                  {result.evidence.runId.slice(0, 8)}
                  {result.evidence.source === 'fixture_replay' ? ' · Fixture replay' : ''}
                  {result.evidence.step ? ' · ' + result.evidence.step : ''}
                  {result.evidence.quote && (
                    <blockquote className="mt-1 border-l border-border pl-2">
                      {result.evidence.quote}
                    </blockquote>
                  )}
                </div>
              )}
              {result?.phase && (
                <div>
                  {result.phase}
                  {result.runId ? ' · Run ' + result.runId.slice(0, 8) : ''}
                </div>
              )}
              {result?.reason && <div>{result.reason.replaceAll('_', ' ')}</div>}
            </article>
          );
        })}
      </details>
    </section>
  );
}
