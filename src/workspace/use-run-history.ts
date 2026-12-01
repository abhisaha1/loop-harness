import { useEffect, useRef, useState } from 'react';
import { fetchRun, fetchRuns, type RunReceipt, type StepReceipt } from './run-api';

export function useRunHistory() {
  const [runs, setRuns] = useState<RunReceipt[]>([]);
  const [runEvents, setRunEvents] = useState<StepReceipt[]>([]);
  const [currentRun, setCurrentRun] = useState<RunReceipt | null>(null);
  const [historyError, setHistoryError] = useState('');
  const trackedWorkflow = useRef('');
  const pinnedRun = useRef('');
  const request = useRef(0);

  function selectWorkflow(id: string) {
    if (id === trackedWorkflow.current) return;
    trackedWorkflow.current = id;
    pinnedRun.current = '';
    request.current++;
    setRuns([]);
    setRunEvents([]);
    setCurrentRun(null);
    setHistoryError('');
    if (id) void refresh(id);
  }

  async function refresh(id = trackedWorkflow.current, runId?: string) {
    if (!id || id !== trackedWorkflow.current) return;
    if (runId) pinnedRun.current = runId;
    const sequence = ++request.current;
    const isCurrent = () => id === trackedWorkflow.current && sequence === request.current;
    try {
      const history = await fetchRuns(id);
      if (!isCurrent()) return;
      const target = pinnedRun.current || history[0]?.id;
      const selected = target ? await fetchRun(id, target) : null;
      if (!isCurrent()) return;
      setRuns(history);
      setCurrentRun(selected);
      setRunEvents(selected?.events ?? []);
      setHistoryError('');
    } catch (error) {
      if (isCurrent())
        setHistoryError(error instanceof Error ? error.message : 'Run updates unavailable');
    }
  }

  function trackRun(workflowId: string, version: string, id: string) {
    if (trackedWorkflow.current !== workflowId) return false;
    const now = Date.now();
    const queued: RunReceipt = {
      id,
      workflowId,
      version,
      source: 'native',
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
      state: 'queued',
      currentNode: null,
      blocker: null,
      nextRunAt: null,
    };
    pinnedRun.current = id;
    setCurrentRun(queued);
    setRunEvents([]);
    setRuns((previous) => [queued, ...previous.filter((run) => run.id !== id)]);
    void refresh();
    return true;
  }

  useEffect(() => {
    const interval = setInterval(() => void refresh(), 1500);
    return () => clearInterval(interval);
  }, []);
  return {
    runs,
    runEvents,
    currentRun,
    selectWorkflow,
    refresh,
    historyError,
    trackRun,
    selectRun: (id: string) => void refresh(trackedWorkflow.current, id),
  };
}
