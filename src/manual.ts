import { DatabaseSync } from 'node:sqlite';
import { submitManualRun } from './manual/submit';
import { executeManualRun } from './manual/execute';
import { mockProvider, type Provider } from './providers';
import { openScheduler } from './scheduler';
export function openManualRuns(path: string, provider: Provider = mockProvider) {
  const db = new DatabaseSync(path);
  const scheduler = openScheduler(path);
  db.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS manual_runs(id TEXT PRIMARY KEY,workflow_id TEXT NOT NULL,job_id TEXT NOT NULL,input TEXT NOT NULL,summary TEXT,state TEXT NOT NULL)',
  );
  const submit = (
    workflowId: string,
    jobId: string,
    input: { text: string } | { priorRunId: string },
  ) => submitManualRun(db, workflowId, jobId, input);
  const run = (workflowId: string, id: string, signal: AbortSignal) =>
    executeManualRun(db, scheduler, provider, workflowId, id, signal);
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
