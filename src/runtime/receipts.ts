import type { openRunHistory } from '../run-history';
import type { openScheduler } from '../scheduler';

type Queue = ReturnType<typeof openScheduler>;
type History = ReturnType<typeof openRunHistory>;

export function recordInterruptedRuns(queue: Queue, history: History) {
  for (const id of queue.runtime.interrupt()) {
    const receipt = history.get(id);
    if (receipt && ['queued', 'running', 'waiting'].includes(receipt.state)) {
      history.record(
        id,
        {
          nodeId: receipt.currentNode ?? 'recovery',
          state: 'interrupted',
          occurredAt: Date.now(),
          artifacts: [],
          summary: 'Run interrupted. Review external receipts before starting a new run.',
        },
        'blocked',
      );
    }
  }
}

export function recordCancelledRuns(
  queue: Queue,
  history: History,
  id: string,
  reason = 'A new draft version was saved.',
) {
  for (const runId of queue.cancelRuntimePending(id)) {
    let receipt = history.get(runId);
    if (!receipt) {
      const queued = queue.get(runId);
      const details = queue.runtime.get(runId);
      if (!queued || !details) continue;
      history.queue(id, details.version, runId, Number(queued.due_at));
      receipt = history.get(runId);
    }
    if (!receipt || !['queued', 'waiting'].includes(receipt.state)) continue;
    history.record(
      runId,
      {
        nodeId: receipt.currentNode ?? 'workflow',
        state: 'cancelled',
        summary: 'Run cancelled. ' + reason,
        occurredAt: Date.now(),
        artifacts: [],
      },
      'cancelled',
    );
  }
}
