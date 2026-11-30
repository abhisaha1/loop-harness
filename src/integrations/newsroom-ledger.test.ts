import { test, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readNewsroomStories } from './newsroom-ledger';

test('reads actual Newsroom SQLite story columns without opening a writer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'newsroom-'));
  try {
    const path = join(dir, 'newsroom.sqlite');
    const db = new DatabaseSync(path);
    db.exec(`CREATE TABLE stories(
      id TEXT PRIMARY KEY,account TEXT,source_url TEXT,source_title TEXT,
      payload TEXT,state TEXT,mode TEXT,created_at TEXT,remote_id TEXT,
      public_url TEXT,written_day TEXT,published_day TEXT
    )`);
    db.prepare(
      `INSERT INTO stories
      (id,account,source_url,source_title,payload,state,mode,created_at,remote_id,public_url)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      'story-1',
      'buildlog',
      'https://example.com/source',
      'An update',
      '{"private":"body"}',
      'published',
      'publish',
      '2026-11-30T06:00:00Z',
      'draft-1',
      'https://letterpad.app/post/example',
    );
    db.close();
    const records = readNewsroomStories(path);
    expect(records).toHaveLength(1);
    expect(records[0].draftId).toBe('draft-1');
    expect(records[0].state).toBe('published');
    expect(records[0].publishedUrl).toContain('/post/example');
    expect(JSON.stringify(records)).not.toContain('private');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
