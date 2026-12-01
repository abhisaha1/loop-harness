import { DatabaseSync } from 'node:sqlite';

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
          "SELECT * FROM evolution_events WHERE workflow=? AND decision NOT IN ('review_suggestion','review_no_change') ORDER BY id DESC LIMIT 100",
        )
        .all(workflow);
    },
    latestReview(workflow: string, version: string) {
      const row = db
        .prepare(
          "SELECT payload FROM evolution_events WHERE workflow=? AND version=? AND decision IN ('review_suggestion','review_no_change') ORDER BY id DESC LIMIT 1",
        )
        .get(workflow, version);
      return row ? (JSON.parse(String(row.payload)) as unknown) : null;
    },
    close: () => db.close(),
  };
}
