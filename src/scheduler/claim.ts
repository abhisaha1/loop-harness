import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { transaction } from './transaction';
export function claimRun(db: DatabaseSync, now: number, leaseMs = 900000, expectedId?: string) {
    return transaction(db, () => {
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
