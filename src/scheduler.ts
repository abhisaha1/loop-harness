import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
export function openScheduler(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS scheduler_workflows(id TEXT PRIMARY KEY, paused INTEGER NOT NULL DEFAULT 0, last_dispatch INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS scheduler_runs(id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES scheduler_workflows(id), state TEXT NOT NULL, due_at INTEGER NOT NULL, lease TEXT, lease_until INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS one_live_workflow ON scheduler_runs(workflow_id) WHERE state IN ('queued','running','waiting');
 CREATE UNIQUE INDEX IF NOT EXISTS one_global_agent ON scheduler_runs((1)) WHERE state='running'; PRAGMA foreign_keys=ON;`);
  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const v = fn();
      db.exec('COMMIT');
      return v;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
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
  function claim(now: number, leaseMs = 900000, expectedId?: string) {
    return tx(() => {
      // Interrupted executions are blocked, never silently replayed.
      db.prepare(
        "UPDATE scheduler_runs SET state='blocked',lease=NULL,lease_until=NULL WHERE state='running' AND lease_until<=?",
      ).run(now);
      if (db.prepare("SELECT id FROM scheduler_runs WHERE state='running'").get()) return undefined;
      const row = db
        .prepare(
          "SELECT r.id,r.workflow_id FROM scheduler_runs r JOIN scheduler_workflows w ON w.id=r.workflow_id WHERE w.paused=0 AND r.state IN ('queued','waiting') AND r.due_at<=? ORDER BY w.last_dispatch,r.due_at,r.id LIMIT 1",
        )
        .get(now);
      if (!row || (expectedId !== undefined && row.id !== expectedId)) return undefined;
      const lease = randomUUID();
      db.prepare("UPDATE scheduler_runs SET state='running',lease=?,lease_until=? WHERE id=?").run(
        lease,
        now + leaseMs,
        row.id,
      );
      db.prepare(
        'UPDATE scheduler_workflows SET last_dispatch=(SELECT COALESCE(MAX(last_dispatch),0)+1 FROM scheduler_workflows) WHERE id=?',
      ).run(row.workflow_id);
      return { id: String(row.id), workflowId: String(row.workflow_id), lease };
    });
  }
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
  return {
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
    get: (id: string) => db.prepare('SELECT * FROM scheduler_runs WHERE id=?').get(id),
    close: () => db.close(),
  };
}
