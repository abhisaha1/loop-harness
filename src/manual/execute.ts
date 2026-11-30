import type { DatabaseSync } from 'node:sqlite';
import type { Provider } from '../providers';
import type { openScheduler } from '../scheduler';
export async function executeManualRun(db: DatabaseSync, scheduler: ReturnType<typeof openScheduler>, provider: Provider, workflowId: string, id: string, signal: AbortSignal) {
    const row = db
      .prepare("SELECT * FROM manual_runs WHERE id=? AND workflow_id=? AND state='queued'")
      .get(id, workflowId);
    if (!row) throw Error('Queued manual run not found');
    // Reserve the shared scheduler slot before invoking any provider.
    scheduler.register(workflowId);
    const ticket = scheduler.enqueue(workflowId, Date.now());
    const claim = scheduler.claim(Date.now(), 900000, ticket);
    if (!claim) {
      scheduler.cancelPending(ticket);
      return false;
    }
    const changed = db
      .prepare("UPDATE manual_runs SET state='running' WHERE id=? AND state='queued'")
      .run(id).changes;
    if (!changed) {
      scheduler.transition(ticket, claim.lease, 'cancelled');
      return false;
    }
    const bounded = AbortSignal.any([signal, AbortSignal.timeout(900000)]);
    try {
      const result = await provider.run(String(row.input), bounded);
      db.prepare('UPDATE manual_runs SET state=?,summary=? WHERE id=?').run(
        result.status,
        result.summary.slice(0, 4000),
        id,
      );
      scheduler.transition(
        ticket,
        claim.lease,
        result.status === 'success' ? 'succeeded' : result.status,
      );
      return true;
    } catch {
      db.prepare("UPDATE manual_runs SET state='failed' WHERE id=?").run(id);
      scheduler.transition(ticket, claim.lease, 'failed');
      return false;
    }
  }
