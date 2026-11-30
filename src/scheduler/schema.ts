import type { DatabaseSync } from 'node:sqlite';
export function initializeScheduler(db: DatabaseSync) {
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS scheduler_workflows(id TEXT PRIMARY KEY, paused INTEGER NOT NULL DEFAULT 0, last_dispatch INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS scheduler_runs(id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES scheduler_workflows(id), state TEXT NOT NULL, due_at INTEGER NOT NULL, lease TEXT, lease_until INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS one_live_workflow ON scheduler_runs(workflow_id) WHERE state IN ('queued','running','waiting');
 CREATE UNIQUE INDEX IF NOT EXISTS one_global_agent ON scheduler_runs((1)) WHERE state='running'; PRAGMA foreign_keys=ON;`);
}
