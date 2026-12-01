import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Workflow } from '../../packages/shared/index';
import type { Cursor } from '../engine';
import { transaction } from '../scheduler/transaction';
import { nextOccurrence } from './calendar';

export function openRuntimeQueue(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS runtime_schedules(
    workflow TEXT PRIMARY KEY, version TEXT NOT NULL, next_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS runtime_run_details(
    run TEXT PRIMARY KEY REFERENCES scheduler_runs(id), version TEXT NOT NULL, cursor TEXT
  );`);
  function register(graph: Workflow, version: string, now: number) {
    const schedule = state(graph.id);
    if (schedule?.version === version) return;
    const nextAt = nextOccurrence(graph.schedule, now);
    transaction(db, () => {
      db.prepare('INSERT OR IGNORE INTO scheduler_workflows(id) VALUES(?)').run(graph.id);
      db.prepare(
        `INSERT INTO runtime_schedules VALUES(?,?,?) ON CONFLICT(workflow)
        DO UPDATE SET version=excluded.version,next_at=excluded.next_at`,
      ).run(graph.id, version, nextAt);
    });
  }
  function state(workflow: string) {
    const row = db
      .prepare(
        `SELECT s.version,s.next_at,w.paused FROM runtime_schedules s
      JOIN scheduler_workflows w ON w.id=s.workflow WHERE s.workflow=?`,
      )
      .get(workflow);
    return row
      ? {
          version: String(row.version),
          nextAt: row.next_at === null ? null : Number(row.next_at),
          paused: Boolean(row.paused),
        }
      : undefined;
  }
  function enqueue(graph: Workflow, now: number, manual: boolean) {
    return transaction(db, () => {
      const schedule = state(graph.id);
      if (
        !schedule ||
        schedule.paused ||
        (!manual && (schedule.nextAt === null || schedule.nextAt > now))
      )
        return;
      const id = randomUUID();
      const inserted = db
        .prepare(
          `INSERT OR IGNORE INTO scheduler_runs(id,workflow_id,state,due_at)
        VALUES(?,?,'queued',?)`,
        )
        .run(id, graph.id, now);
      if (!inserted.changes) return;
      db.prepare('INSERT INTO runtime_run_details VALUES(?,?,NULL)').run(id, schedule.version);
      if (schedule.nextAt !== null && schedule.nextAt <= now) {
        db.prepare('UPDATE runtime_schedules SET next_at=? WHERE workflow=?').run(
          nextOccurrence(graph.schedule, now, schedule.nextAt),
          graph.id,
        );
      }
      return id;
    });
  }
  function get(id: string) {
    const row = db.prepare('SELECT version,cursor FROM runtime_run_details WHERE run=?').get(id);
    if (!row) return;
    return {
      version: String(row.version),
      cursor: row.cursor === null ? undefined : (JSON.parse(String(row.cursor)) as Cursor),
    };
  }
  function save(id: string, cursor: Cursor) {
    db.prepare('UPDATE runtime_run_details SET cursor=? WHERE run=?').run(
      JSON.stringify(cursor),
      id,
    );
  }
  function interrupt() {
    return db
      .prepare(
        `UPDATE scheduler_runs SET state='blocked',lease=NULL,lease_until=NULL
      WHERE state='running' AND id IN (SELECT run FROM runtime_run_details) RETURNING id`,
      )
      .all()
      .map((row) => String(row.id));
  }
  function cancelWorkflowPending(workflow: string) {
    return transaction(db, () =>
      db
        .prepare(
          `UPDATE scheduler_runs SET state='cancelled' WHERE state IN ('queued','waiting')
          AND id IN (SELECT run FROM runtime_run_details WHERE run IN
          (SELECT id FROM scheduler_runs WHERE workflow_id=?)) RETURNING id`,
        )
        .all(workflow)
        .map((row) => String(row.id)),
    );
  }
  function hasPending(workflow: string, includeQueued = true) {
    return Boolean(
      db
        .prepare(
          "SELECT 1 FROM scheduler_runs WHERE workflow_id=? AND (state IN ('running','waiting') OR (? AND state='queued')) LIMIT 1",
        )
        .get(workflow, Number(includeQueued)),
    );
  }
  return { register, state, enqueue, get, save, interrupt, cancelWorkflowPending, hasPending };
}
