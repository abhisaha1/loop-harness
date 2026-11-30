import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { readFileSync } from 'node:fs';
export const recordTables = [
  'versions',
  'jobs',
  'edges',
  'runs',
  'events',
  'artifacts',
  'learnings',
] as const;
export type RecordTable = (typeof recordTables)[number];
export function openDatabase(path: string) {
  const sqlite = new DatabaseSync(path);
  sqlite.exec(
    'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY)',
  );
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    if (!sqlite.prepare('SELECT version FROM migrations WHERE version=1').get()) {
      sqlite.exec(readFileSync(new URL('./migrations/001.sql', import.meta.url), 'utf8'));
      sqlite.exec('INSERT INTO migrations VALUES(1)');
    }
    sqlite.exec('COMMIT');
  } catch (e) {
    sqlite.exec('ROLLBACK');
    sqlite.close();
    throw e;
  }
  const db = drizzle(async (sql, params, method) => {
    const stmt = sqlite.prepare(sql);
    if (method === 'run') {
      stmt.run(...params);
      return { rows: [] };
    }
    const rows = stmt.all(...params).map((row) => Object.values(row));
    return { rows: method === 'get' ? (rows[0] ?? []) : rows };
  });
  function put(table: RecordTable, workflowId: string, id: string, payload: unknown) {
    if (!recordTables.includes(table)) throw Error('Invalid table');
    sqlite
      .prepare(`INSERT INTO ${table}(workflow_id,id,payload) VALUES(?,?,?)`)
      .run(workflowId, id, JSON.stringify(payload));
  }
  function get(table: RecordTable, workflowId: string, id: string) {
    if (!recordTables.includes(table)) throw Error('Invalid table');
    const row = sqlite
      .prepare(`SELECT payload FROM ${table} WHERE workflow_id=? AND id=?`)
      .get(workflowId, id);
    return row ? JSON.parse(String(row.payload)) : undefined;
  }
  return {
    db,
    createWorkflow: (id: string, goal: string) =>
      sqlite.prepare('INSERT INTO workflows VALUES(?,?)').run(id, goal),
    put,
    get,
    close: () => sqlite.close(),
  };
}
