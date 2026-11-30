import { useState } from 'react';
import { fetchRun, fetchRuns, type RunReceipt, type StepReceipt } from './run-api';

export function useRunHistory() {
  const [runs, setRuns] = useState<RunReceipt[]>([]);
  const [runEvents, setRunEvents] = useState<StepReceipt[]>([]);
  const [currentRun, setCurrentRun] = useState<RunReceipt | null>(null);
  const [trackedWorkflow, setTrackedWorkflow] = useState('');
  function selectWorkflow(id: string) {
    setTrackedWorkflow(id);
    setRuns([]);
    setRunEvents([]);
    setCurrentRun(null);
    if (id) void refresh(id).catch(() => undefined);
  }
  async function refresh(id = trackedWorkflow, runId?: string) {
    if (!id) return;
    const history = await fetchRuns(id);
    const target = runId ?? history[0]?.id;
    const selected = target ? await fetchRun(id, target) : null;
    setRuns(history);
    setCurrentRun(selected);
    setRunEvents(selected?.events ?? []);
  }
  return { runs, runEvents, currentRun, selectWorkflow, refresh };
}
