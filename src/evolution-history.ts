import type { ImprovementTest } from './improvements/results';
import { DatabaseSync } from 'node:sqlite';
import { restoreRecordedReview, type SavedRecordedReview } from './evolution-review';

export type EvolutionEvent = {
  workflow: string;
  version: string;
  decision: string;
  promoted?: string;
  experiment?: unknown;
};

export function ensureEvolutionHistory(db: DatabaseSync) {
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS evolution_events(
      id INTEGER PRIMARY KEY, workflow TEXT NOT NULL, version TEXT NOT NULL,
      decision TEXT NOT NULL, promoted TEXT, payload TEXT NOT NULL, created INTEGER NOT NULL
    )`);
}

export function insertEvolutionEvent(db: DatabaseSync, event: EvolutionEvent) {
  db.prepare(
    'INSERT INTO evolution_events(workflow,version,decision,promoted,payload,created) VALUES(?,?,?,?,?,?)',
  ).run(
    event.workflow,
    event.version,
    event.decision,
    event.promoted ?? null,
    JSON.stringify(event.experiment ?? null),
    Date.now(),
  );
}

export function openEvolutionHistory(path: string) {
  const db = new DatabaseSync(path);
  ensureEvolutionHistory(db);
  return {
    record: (event: EvolutionEvent) => insertEvolutionEvent(db, event),
    list(workflow: string) {
      return db
        .prepare('SELECT * FROM evolution_events WHERE workflow=? ORDER BY id DESC LIMIT 100')
        .all(workflow);
    },
    listExperiments(workflow: string) {
      return db
        .prepare(
          "SELECT * FROM evolution_events WHERE workflow=? AND decision NOT GLOB 'review_*' ORDER BY id DESC LIMIT 100",
        )
        .all(workflow);
    },
    latestReview(workflow: string, version?: string, runId?: string): SavedRecordedReview | null {
      const row = db
        .prepare(
          "SELECT id,version,payload FROM evolution_events WHERE workflow=? AND (? IS NULL OR version=?) AND (? IS NULL OR json_extract(payload,'$.runId')=?) AND decision IN ('review_suggestion','review_no_change') ORDER BY id DESC LIMIT 1",
        )
        .get(workflow, version ?? null, version ?? null, runId ?? null, runId ?? null);
      if (!row) return null;
      const decision = db
        .prepare(
          "SELECT decision,promoted FROM evolution_events WHERE workflow=? AND version=? AND decision IN ('review_applied','review_dismissed') AND json_extract(payload,'$.reviewId')=? ORDER BY id DESC LIMIT 1",
        )
        .get(workflow, String(row.version), Number(row.id));
      const tested = db
        .prepare(
          "SELECT payload FROM evolution_events WHERE workflow=? AND version=? AND decision IN ('review_tested','review_testing') AND json_extract(payload,'$.reviewId')=? ORDER BY id DESC LIMIT 1",
        )
        .get(workflow, String(row.version), Number(row.id));
      return {
        ...(tested && {
          test: (JSON.parse(String(tested.payload)) as { test: ImprovementTest }).test,
        }),
        ...restoreRecordedReview(JSON.parse(String(row.payload))),
        id: Number(row.id),
        version: String(row.version),
        decision: decision
          ? {
              choice: decision.decision === 'review_applied' ? 'yes' : 'no',
              version: typeof decision.promoted === 'string' ? decision.promoted : null,
            }
          : null,
      };
    },
    close: () => db.close(),
  };
}
