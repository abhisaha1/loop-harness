import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { agentPromptLimit } from './agent-prompt';

export type RunState =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'failed'
  | 'blocked'
  | 'cancelled';
export type RunEvent = {
  runId: string;
  nodeId: string;
  state: string;
  summary: string;
  input?: string;
  occurredAt: number;
  artifacts: string[];
};
export type RunRecord = {
  id: string;
  workflowId: string;
  version: string;
  source: 'native' | 'hermes' | 'letterpad';
  startedAt: number;
  updatedAt: number;
  finishedAt: number | null;
  state: RunState;
  currentNode: string | null;
  blocker: string | null;
  nextRunAt: number | null;
};

export function openRunHistory(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS observed_runs(
      id TEXT PRIMARY KEY,workflow_id TEXT NOT NULL,version TEXT NOT NULL,
      source TEXT NOT NULL,started_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
      finished_at INTEGER,state TEXT NOT NULL,current_node TEXT,
      blocker TEXT,next_run_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS observed_workflow_runs ON observed_runs(workflow_id,started_at DESC);
    CREATE TABLE IF NOT EXISTS observed_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,run_id TEXT NOT NULL REFERENCES observed_runs(id),
      node_id TEXT NOT NULL,state TEXT NOT NULL,summary TEXT NOT NULL,
      occurred_at INTEGER NOT NULL,artifacts TEXT NOT NULL,input TEXT
    );
    CREATE INDEX IF NOT EXISTS observed_run_events ON observed_events(run_id,id);
    PRAGMA foreign_keys=ON;`);
  const eventColumns = db.prepare('PRAGMA table_info(observed_events)').all();
  if (!eventColumns.some((column) => String(column.name) === 'input'))
    db.exec('ALTER TABLE observed_events ADD COLUMN input TEXT');

  function start(
    workflowId: string,
    version: string,
    nodeId: string,
    now = Date.now(),
    id: string = randomUUID(),
    nextRunAt: number | null = null,
  ) {
    db.prepare(`INSERT INTO observed_runs VALUES(?,?,?,?,?,?,NULL,'running',?,NULL,?)`).run(
      id,
      workflowId,
      version,
      'native',
      now,
      now,
      nodeId,
      nextRunAt,
    );
    return id;
  }
  function queue(workflowId: string, version: string, id: string, now: number) {
    db.prepare(
      `INSERT OR IGNORE INTO observed_runs VALUES(?,?,?,?,?,?,NULL,'queued',NULL,NULL,NULL)`,
    ).run(id, workflowId, version, 'native', now, now);
  }
  function beginQueued(id: string, nodeId: string, now: number, nextRunAt: number | null) {
    db.prepare(
      `UPDATE observed_runs SET state='running',updated_at=?,current_node=?,next_run_at=?
      WHERE id=? AND state='queued'`,
    ).run(now, nodeId, nextRunAt, id);
  }
  function record(
    runId: string,
    event: Omit<RunEvent, 'runId'>,
    status: RunState,
    nextNode?: string,
  ) {
    if (
      event.summary.length > 4000 ||
      event.artifacts.length > 20 ||
      (event.input?.length ?? 0) > agentPromptLimit
    )
      throw Error('Run event exceeds limits');
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db.prepare('SELECT state FROM observed_runs WHERE id=?').get(runId);
      if (!row || !['queued', 'running', 'waiting'].includes(String(row.state)))
        throw Error('Run is not writable');
      db.prepare(
        'INSERT INTO observed_events(run_id,node_id,state,summary,occurred_at,artifacts,input) VALUES(?,?,?,?,?,?,?)',
      ).run(
        runId,
        event.nodeId,
        event.state,
        event.summary,
        event.occurredAt,
        JSON.stringify(event.artifacts),
        event.input ?? null,
      );
      const finished = ['succeeded', 'failed', 'blocked', 'cancelled'].includes(status);
      db.prepare(
        'UPDATE observed_runs SET state=?,updated_at=?,finished_at=?,current_node=?,blocker=? WHERE id=?',
      ).run(
        status,
        event.occurredAt,
        finished ? event.occurredAt : null,
        nextNode ?? null,
        status === 'blocked' ? event.summary.slice(0, 1000) : null,
        runId,
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function events(runId: string): RunEvent[] {
    return db
      .prepare('SELECT * FROM observed_events WHERE run_id=? ORDER BY id')
      .all(runId)
      .map((row) => {
        const event: RunEvent = {
          runId,
          nodeId: String(row.node_id),
          state: String(row.state),
          summary: String(row.summary),
          occurredAt: Number(row.occurred_at),
          artifacts: JSON.parse(String(row.artifacts)) as string[],
        };
        if (typeof row.input === 'string') event.input = row.input;
        return event;
      });
  }
  function get(runId: string): RunRecord | undefined {
    const row = db.prepare('SELECT * FROM observed_runs WHERE id=?').get(runId);
    return row ? decode(row) : undefined;
  }
  function list(workflowId: string, limit = 20): RunRecord[] {
    return db
      .prepare('SELECT * FROM observed_runs WHERE workflow_id=? ORDER BY started_at DESC LIMIT ?')
      .all(workflowId, Math.max(1, Math.min(100, limit)))
      .map(decode);
  }
  function latestSuccess(workflowId: string, version: string) {
    const row = db
      .prepare(
        "SELECT * FROM observed_runs WHERE workflow_id=? AND version=? AND state='succeeded' ORDER BY started_at DESC LIMIT 1",
      )
      .get(workflowId, version);
    return row ? decode(row) : undefined;
  }
  return {
    start,
    queue,
    beginQueued,
    record,
    events,
    get,
    list,
    latestSuccess,
    close: () => db.close(),
  };
}
function decode(row: Record<string, unknown>): RunRecord {
  return {
    id: String(row.id),
    workflowId: String(row.workflow_id),
    version: String(row.version),
    source: String(row.source) as RunRecord['source'],
    startedAt: Number(row.started_at),
    updatedAt: Number(row.updated_at),
    finishedAt: row.finished_at === null ? null : Number(row.finished_at),
    state: String(row.state) as RunState,
    currentNode: row.current_node === null ? null : String(row.current_node),
    blocker: row.blocker === null ? null : String(row.blocker),
    nextRunAt: row.next_run_at === null ? null : Number(row.next_run_at),
  };
}
