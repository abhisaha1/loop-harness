import { DatabaseSync } from 'node:sqlite';

export function openEvolutionHistory(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS evolution_events(
      id INTEGER PRIMARY KEY, workflow TEXT NOT NULL, version TEXT NOT NULL,
      decision TEXT NOT NULL, promoted TEXT, payload TEXT NOT NULL, created INTEGER NOT NULL
    )`);
  return {
    record(event: { workflow: string; version: string; decision: string; promoted?: string; experiment?: unknown }) {
      db.prepare('INSERT INTO evolution_events(workflow,version,decision,promoted,payload,created) VALUES(?,?,?,?,?,?)')
        .run(event.workflow, event.version, event.decision, event.promoted ?? null, JSON.stringify(event.experiment ?? null), Date.now());
    },
    list(workflow: string) {
      return db.prepare('SELECT * FROM evolution_events WHERE workflow=? ORDER BY id DESC LIMIT 100').all(workflow);
    },
    close: () => db.close(),
  };
}
