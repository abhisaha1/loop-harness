import type { openRunHistory } from '../run-history';
import type { openScheduler } from '../scheduler';

type Queue = ReturnType<typeof openScheduler>;
type History = ReturnType<typeof openRunHistory>;

export function recordInterruptedRuns(queue: Queue, history: History) {
  for (const id of queue.runtime.interrupt()) {
    const receipt = history.get(id);
    if (receipt?.state === 'running' || receipt?.state === 'waiting') {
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

export function recordCancelledRuns(queue: Queue, history: History, id: string) {
  for (const runId of queue.cancelRuntimePending(id)) {
    const receipt = history.get(runId);
    if (receipt?.state !== 'waiting') continue;
    history.record(
      runId,
      {
        nodeId: receipt.currentNode ?? 'workflow',
        state: 'cancelled',
        summary: 'Waiting run cancelled because a new draft version was saved.',
        occurredAt: Date.now(),
        artifacts: [],
      },
      'cancelled',
    );
  }
}
