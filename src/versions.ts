import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { workflow, type Workflow } from '../packages/shared/index';
import {
  ensureEvolutionHistory,
  insertEvolutionEvent,
  type EvolutionEvent,
} from './evolution-history';
export function openVersions(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS graph_versions(workflow TEXT NOT NULL,id TEXT NOT NULL,parent TEXT,payload TEXT NOT NULL,PRIMARY KEY(workflow,id)); CREATE TABLE IF NOT EXISTS graph_heads(workflow TEXT PRIMARY KEY,version TEXT NOT NULL)',
  );
  ensureEvolutionHistory(db);
  function get(w: string, id: string) {
    const row = db
      .prepare('SELECT payload FROM graph_versions WHERE workflow=? AND id=?')
      .get(w, id);
    return row ? workflow.parse(JSON.parse(String(row.payload))) : undefined;
  }
  function head(w: string) {
    const row = db.prepare('SELECT version FROM graph_heads WHERE workflow=?').get(w);
    return row ? String(row.version) : undefined;
  }
  db.exec('CREATE TABLE IF NOT EXISTS workflow_trash(workflow TEXT PRIMARY KEY)');
  const isArchived = (id: string) =>
    Boolean(db.prepare('SELECT 1 FROM workflow_trash WHERE workflow=?').get(id));
  function list(includeArchived = false) {
    return db
      .prepare(
        `SELECT h.workflow,h.version,t.workflow AS archived FROM graph_heads h
        LEFT JOIN workflow_trash t ON t.workflow=h.workflow
        WHERE ? OR t.workflow IS NULL ORDER BY h.workflow`,
      )
      .all(Number(includeArchived))
      .map((row) => ({
        version: String(row.version),
        graph: get(String(row.workflow), String(row.version))!,
        ...(row.archived && { archived: true as const }),
      }));
  }
  function setArchived(id: string, version: string, archived: boolean) {
    const operation = archived
      ? 'INSERT OR IGNORE INTO workflow_trash SELECT workflow FROM graph_heads WHERE workflow=? AND version=?'
      : 'DELETE FROM workflow_trash WHERE workflow IN (SELECT workflow FROM graph_heads WHERE workflow=? AND version=?)';
    return db.prepare(operation).run(id, version).changes === 1;
  }
  function writeVersion(
    graph: Workflow,
    expected: string | undefined,
    atBoundary: boolean,
    preserveObjective: boolean,
    event?: Omit<EvolutionEvent, 'promoted'>,
  ) {
    if (!atBoundary) throw new Error('Iteration boundary required');
    const g = workflow.parse(graph);
    db.exec('BEGIN IMMEDIATE');
    try {
      if (isArchived(g.id)) throw new Error('Restore the workflow from Trash before editing.');
      if (head(g.id) !== expected) throw new Error('Stale version');
      const previous = expected ? get(g.id, expected) : undefined;
      if (
        preserveObjective &&
        previous &&
        (previous.goal !== g.goal || JSON.stringify(previous.metric) !== JSON.stringify(g.metric))
      )
        throw new Error('Immutable goal or metric');
      const id = randomUUID();
      db.prepare('INSERT INTO graph_versions VALUES(?,?,?,?)').run(
        g.id,
        id,
        expected ?? null,
        JSON.stringify(g),
      );
      db.prepare(
        'INSERT INTO graph_heads VALUES(?,?) ON CONFLICT(workflow) DO UPDATE SET version=excluded.version',
      ).run(g.id, id);
      if (event) {
        if (event.workflow !== g.id || event.version !== expected)
          throw new Error('Invalid evolution receipt');
        insertEvolutionEvent(db, { ...event, promoted: id });
      }
      db.exec('COMMIT');
      return id;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  function activate(graph: Workflow, expected: string | undefined, atBoundary: boolean) {
    return writeVersion(graph, expected, atBoundary, true);
  }
  function saveDraft(graph: Workflow, expected: string) {
    if (graph.status !== 'draft') throw new Error('A draft version is required');
    return writeVersion(graph, expected, true, false);
  }
  function rollback(w: string, target: string, expected: string, atBoundary: boolean) {
    const g = get(w, target);
    if (!g) throw new Error('Unknown version');
    return activate(g, expected, atBoundary);
  }
  function commitEvolution(
    graph: Workflow,
    expected: string,
    event: Omit<EvolutionEvent, 'promoted'>,
  ) {
    return writeVersion(graph, expected, true, true, event);
  }
  return {
    get,
    head,
    list,
    isArchived,
    setArchived,
    activate,
    saveDraft,
    rollback,
    commitEvolution,
    close: () => db.close(),
  };
}
