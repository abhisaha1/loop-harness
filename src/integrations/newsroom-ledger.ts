import { DatabaseSync } from 'node:sqlite';

export type NewsroomStory = {
  id: string;
  account: string;
  title: string;
  sourceUrl: string;
  state: 'creating' | 'drafted' | 'publishing' | 'published' | 'skipped';
  mode: string;
  createdAt: string;
  draftId: string | null;
  publishedUrl: string | null;
};

// The Newsroom data volume must be mounted read-only. Never import its private payload.
export function readNewsroomStories(path: string, limit = 25): NewsroomStory[] {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = database
      .prepare(
        `SELECT id,account,source_title,source_url,state,mode,created_at,
              remote_id,public_url
       FROM stories ORDER BY created_at DESC LIMIT ?`,
      )
      .all(Math.max(1, Math.min(100, limit)));
    return rows.map((row) => ({
      id: String(row.id),
      account: String(row.account),
      title: String(row.source_title),
      sourceUrl: String(row.source_url),
      state: String(row.state) as NewsroomStory['state'],
      mode: String(row.mode),
      createdAt: String(row.created_at),
      draftId: row.remote_id === null ? null : String(row.remote_id),
      publishedUrl: row.public_url === null ? null : String(row.public_url),
    }));
  } finally {
    database.close();
  }
}
