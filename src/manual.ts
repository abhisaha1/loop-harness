import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mockProvider, type Provider } from './providers';
import { openScheduler } from './scheduler';
export function openManualRuns(path: string, provider: Provider = mockProvider) {
  const db = new DatabaseSync(path);
  const scheduler = openScheduler(path);
  db.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS manual_runs(id TEXT PRIMARY KEY,workflow_id TEXT NOT NULL,job_id TEXT NOT NULL,input TEXT NOT NULL,summary TEXT,state TEXT NOT NULL)',
  );
  function submit(
    workflowId: string,
    jobId: string,
    input: { text: string } | { priorRunId: string },
  ) {
    let prompt: string;
    if ('text' in input) prompt = input.text;
    else {
      const prior = db
        .prepare("SELECT summary FROM manual_runs WHERE id=? AND workflow_id=? AND state='success'")
        .get(input.priorRunId, workflowId);
      if (!prior) throw Error('Prior handoff unavailable');
      prompt = String(prior.summary);
    }
    if (prompt.length > 4000) throw Error('Input exceeds context limit');
    const id = randomUUID();
    db.prepare("INSERT INTO manual_runs VALUES(?,?,?,?,NULL,'queued')").run(
      id,
      workflowId,
      jobId,
      prompt,
    );
    return id;
  }
  async function run(workflowId: string, id: string, signal: AbortSignal) {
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
  return {
    submit,
    run,
    history: (workflowId: string) =>
      db
        .prepare('SELECT * FROM manual_runs WHERE workflow_id=? ORDER BY rowid DESC')
        .all(workflowId),
    close: () => {
      scheduler.close();
      db.close();
    },
  };
}
