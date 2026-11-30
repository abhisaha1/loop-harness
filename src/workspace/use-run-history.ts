import { useEffect, useRef, useState } from 'react';
import { fetchRun, fetchRuns, type RunReceipt, type StepReceipt } from './run-api';

export function useRunHistory() {
  const [runs, setRuns] = useState<RunReceipt[]>([]);
  const [runEvents, setRunEvents] = useState<StepReceipt[]>([]);
  const [currentRun, setCurrentRun] = useState<RunReceipt | null>(null);
  const trackedWorkflow = useRef('');
  const request = useRef(0);
  function selectWorkflow(id: string) {
    trackedWorkflow.current = id;
    setRuns([]);
    setRunEvents([]);
    setCurrentRun(null);
    if (id) void refresh(id).catch(() => undefined);
  }
  async function refresh(id = trackedWorkflow.current, runId?: string) {
    if (!id || id !== trackedWorkflow.current) return;
    const sequence = ++request.current;
    const history = await fetchRuns(id);
    const target = runId ?? history[0]?.id;
    const selected = target ? await fetchRun(id, target) : null;
    if (id !== trackedWorkflow.current || sequence !== request.current) return;
    setRuns(history);
    setCurrentRun(selected);
    setRunEvents(selected?.events ?? []);
  }
  useEffect(() => {
    const interval = setInterval(() => void refresh().catch(() => undefined), 3000);
    return () => clearInterval(interval);
  }, []);
  return { runs, runEvents, currentRun, selectWorkflow, refresh };
}
