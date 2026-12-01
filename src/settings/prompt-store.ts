import { DatabaseSync } from 'node:sqlite';
import { transaction } from '../scheduler/transaction';
import { promptCatalog, type PromptId, type PromptSnapshot } from './prompts';

export function openPromptStore(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS prompt_revisions (
      revision INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, text TEXT, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS prompt_revisions_by_id ON prompt_revisions(id, revision);`);
  const latest = db.prepare(
    'SELECT revision, text FROM prompt_revisions WHERE id=? AND revision<=? ORDER BY revision DESC LIMIT 1',
  );
  function revision() {
    return Number(
      db.prepare('SELECT COALESCE(MAX(revision), 0) AS value FROM prompt_revisions').get()?.value,
    );
  }
  function snapshot(at = revision()): PromptSnapshot {
    const text: PromptSnapshot['text'] = {};
    for (const id of Object.keys(promptCatalog) as PromptId[]) {
      const row = latest.get(id, at);
      if (typeof row?.text === 'string') text[id] = row.text;
    }
    return { revision: at, text };
  }
  function list() {
    const at = revision();
    return (Object.keys(promptCatalog) as PromptId[]).map((id) => {
      const { title, context, text } = promptCatalog[id];
      const row = latest.get(id, at);
      return {
        id,
        title,
        context,
        defaultText: text,
        text: typeof row?.text === 'string' ? row.text : text,
        revision: Number(row?.revision ?? 0),
        customized: typeof row?.text === 'string',
      };
    });
  }
  function save(id: PromptId, text: string | null, expected: number) {
    return transaction(db, () => {
      if (Number(latest.get(id, revision())?.revision ?? 0) !== expected) return false;
      db.prepare('INSERT INTO prompt_revisions(id,text,created_at) VALUES(?,?,?)').run(
        id,
        text,
        Date.now(),
      );
      return true;
    });
  }
  function history(id: PromptId) {
    return db
      .prepare(
        'SELECT revision, text, created_at AS createdAt FROM prompt_revisions WHERE id=? ORDER BY revision DESC LIMIT 30',
      )
      .all(id)
      .map((row) => ({
        revision: Number(row.revision),
        text: typeof row.text === 'string' ? row.text : null,
        createdAt: Number(row.createdAt),
      }));
  }
  return { revision, snapshot, list, save, history, close: () => db.close() };
}
