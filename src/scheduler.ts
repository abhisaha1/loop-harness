import { openRuntimeQueue } from './runtime/queue';
import { claimRun } from './scheduler/claim';
import { initializeScheduler } from './scheduler/schema';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
export function openScheduler(path: string) {
  const db = new DatabaseSync(path);
  initializeScheduler(db);
  function register(id: string) {
    db.prepare('INSERT OR IGNORE INTO scheduler_workflows(id) VALUES(?)').run(id);
  }
  function enqueue(workflowId: string, dueAt: number) {
    const id = randomUUID();
    db.prepare(
      "INSERT INTO scheduler_runs(id,workflow_id,state,due_at) VALUES(?,?,'queued',?)",
    ).run(id, workflowId, dueAt);
    return id;
  }
  const claim = (now: number, leaseMs = 900000, expectedId?: string) =>
    claimRun(db, now, leaseMs, expectedId);
  function transition(
    id: string,
    lease: string,
    state: 'waiting' | 'succeeded' | 'failed' | 'blocked' | 'cancelled',
    dueAt = 0,
  ) {
    return (
      db
        .prepare(
          "UPDATE scheduler_runs SET state=?,due_at=?,lease=NULL,lease_until=NULL WHERE id=? AND lease=? AND state='running'",
        )
        .run(state, dueAt, id, lease).changes === 1
    );
  }
  const runtime = openRuntimeQueue(db);
  return {
    runtime,
    register,
    enqueue,
    claim,
    transition,
    pause: (id: string, paused: boolean) =>
      db.prepare('UPDATE scheduler_workflows SET paused=? WHERE id=?').run(Number(paused), id),
    cancelPending: (id: string) =>
      db
        .prepare(
          "UPDATE scheduler_runs SET state='cancelled' WHERE id=? AND state IN ('queued','waiting')",
        )
        .run(id),
    cancelRuntimePending: (workflowId: string) => runtime.cancelWorkflowPending(workflowId),
    get: (id: string) => db.prepare('SELECT * FROM scheduler_runs WHERE id=?').get(id),
    close: () => db.close(),
  };
}
