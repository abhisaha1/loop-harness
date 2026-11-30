import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
export function openActionLedger(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS action_ledger(workflow TEXT NOT NULL, key TEXT NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('intent','succeeded','blocked')), outcome TEXT, PRIMARY KEY(workflow,key))",
  );
  function begin(workflow: string, key: string, payload: string) {
    const digest = createHash('sha256').update(payload).digest('hex');
    const inserted = db
      .prepare("INSERT OR IGNORE INTO action_ledger VALUES(?,?,?,'intent',NULL)")
      .run(workflow, key, digest);
    if (inserted.changes === 1) return 'execute' as const;
    const row = db
      .prepare('SELECT digest,state FROM action_ledger WHERE workflow=? AND key=?')
      .get(workflow, key);
    if (row?.digest !== digest) throw new Error('Action key payload mismatch');
    return row.state === 'succeeded' ? ('completed' as const) : ('blocked' as const);
  }
  function finish(workflow: string, key: string, outcome: string) {
    return (
      db
        .prepare(
          "UPDATE action_ledger SET state='succeeded',outcome=? WHERE workflow=? AND key=? AND state='intent'",
        )
        .run(outcome.slice(0, 4000), workflow, key).changes === 1
    );
  }
  function block(workflow: string, key: string) {
    return (
      db
        .prepare(
          "UPDATE action_ledger SET state='blocked' WHERE workflow=? AND key=? AND state='intent'",
        )
        .run(workflow, key).changes === 1
    );
  }
  return {
    begin,
    finish,
    block,
    get: (workflow: string, key: string) =>
      db.prepare('SELECT * FROM action_ledger WHERE workflow=? AND key=?').get(workflow, key),
    close: () => db.close(),
  };
}
