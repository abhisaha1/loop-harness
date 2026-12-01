import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
export function openMemory(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE VIRTUAL TABLE IF NOT EXISTS learning_fts USING fts5(workflow UNINDEXED,id UNINDEXED,source UNINDEXED,created UNINDEXED,body)',
  );
  function add(workflow: string, source: string, body: string, now = Date.now()) {
    if (!workflow || !source || source.length > 256 || !body.trim() || body.length > 4000)
      throw new Error('Invalid learning');
    const id = randomUUID();
    db.prepare('INSERT INTO learning_fts VALUES(?,?,?,?,?)').run(workflow, id, source, now, body);
    return id;
  }
  function bodiesFromRun(workflow: string, run: string) {
    return db
      .prepare('SELECT body FROM learning_fts WHERE workflow=? AND source=?')
      .all(workflow, 'run:' + run)
      .map((row) => String(row.body));
  }
  function saveFromRun(workflow: string, run: string, body: string) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const source = 'run:' + run;
      const saved = db
        .prepare('SELECT id FROM learning_fts WHERE workflow=? AND source=? AND body=? LIMIT 1')
        .get(workflow, source, body);
      const id = saved ? String(saved.id) : add(workflow, source, body);
      db.exec('COMMIT');
      return id;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function search(workflow: string, query: string, limit = 5) {
    const words = query
      .slice(0, 512)
      .match(/[\p{L}\p{N}]+/gu)
      ?.slice(0, 12);
    if (!words?.length) return [];
    const match = words.map((w) => '"' + w + '"').join(' OR ');
    return db
      .prepare(
        'SELECT id,source,body,created FROM learning_fts WHERE workflow=? AND learning_fts MATCH ? ORDER BY rank LIMIT ?',
      )
      .all(workflow, match, Math.max(1, Math.min(10, Math.trunc(limit) || 1)));
  }
  function prune(workflow: string, before: number) {
    return db
      .prepare('DELETE FROM learning_fts WHERE workflow=? AND created<?')
      .run(workflow, before).changes;
  }
  function list(workflow: string, query = '') {
    if (query.trim()) return search(workflow, query, 10);
    return db
      .prepare(
        'SELECT id,source,body,created FROM learning_fts WHERE workflow=? ORDER BY CAST(created AS INTEGER) DESC LIMIT 100',
      )
      .all(workflow);
  }
  function latest(workflow: string) {
    const row = db
      .prepare(
        'SELECT id,body FROM learning_fts WHERE workflow=? ORDER BY CAST(created AS INTEGER) DESC, rowid DESC LIMIT 1',
      )
      .get(workflow);
    return row ? { id: String(row.id), body: String(row.body) } : undefined;
  }
  return { add, search, list, latest, prune, bodiesFromRun, saveFromRun, close: () => db.close() };
}
