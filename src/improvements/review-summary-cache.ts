import { DatabaseSync } from 'node:sqlite';
import { transaction } from '../scheduler/transaction';
import type { ReviewSummary } from './review-summarizer';

const lifetime = 7 * 24 * 60 * 60 * 1000;

export function openReviewSummaryCache(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS review_summaries (
      key TEXT PRIMARY KEY, payload TEXT NOT NULL, created INTEGER NOT NULL
    );`);
  const select = db.prepare('SELECT payload FROM review_summaries WHERE key=? AND created>=?');
  const insert = db.prepare(`INSERT INTO review_summaries VALUES(?,?,?)
    ON CONFLICT(key) DO UPDATE SET payload=excluded.payload, created=excluded.created`);
  const prune = db.prepare(`DELETE FROM review_summaries WHERE created < ? OR key IN
    (SELECT key FROM review_summaries ORDER BY created DESC, rowid DESC LIMIT -1 OFFSET 128)`);
  return {
    get(key: string): unknown {
      const row = select.get(key, Date.now() - lifetime);
      return typeof row?.payload === 'string' ? JSON.parse(row.payload) : undefined;
    },
    save(key: string, summary: ReviewSummary) {
      transaction(db, () => {
        const now = Date.now();
        insert.run(key, JSON.stringify(summary), now);
        prune.run(now - lifetime);
      });
    },
    close: () => db.close(),
  };
}
