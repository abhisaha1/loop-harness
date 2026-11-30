import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
export const handoffRecord = z
  .object({
    summary: z.string().max(2000),
    nextActions: z.array(z.string().max(250)).max(5),
    artifactIds: z.array(z.string().min(1).max(128)).max(20),
    questions: z.array(z.string().max(250)).max(5),
  })
  .strict();
export type HandoffRecord = z.infer<typeof handoffRecord>;
export function openHandoffs(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS handoff_records(workflow TEXT NOT NULL,run TEXT NOT NULL,job TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(workflow,run,job))',
  );
  function save(workflow: string, run: string, job: string, value: HandoffRecord) {
    const record = handoffRecord.parse(value);
    db.prepare('INSERT INTO handoff_records VALUES(?,?,?,?)').run(
      workflow,
      run,
      job,
      JSON.stringify(record),
    );
  }
  function get(workflow: string, run: string, job: string) {
    const row = db
      .prepare('SELECT payload FROM handoff_records WHERE workflow=? AND run=? AND job=?')
      .get(workflow, run, job);
    return row ? handoffRecord.parse(JSON.parse(String(row.payload))) : undefined;
  }
  return { save, get, close: () => db.close() };
}
