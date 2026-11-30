import { test, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from './db';
test('restart and workflow isolation', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-'));
  try {
    const path = join(dir, 'db.sqlite');
    let db = openDatabase(path);
    db.createWorkflow('a', 'goal');
    db.createWorkflow('b', 'other');
    db.put('jobs', 'a', 'job', { x: 1 });
    expect(() => db.put('jobs', 'missing', 'job', {})).toThrow();
    db.close();
    db = openDatabase(path);
    expect(db.get('jobs', 'a', 'job')).toEqual({ x: 1 });
    expect(db.get('jobs', 'b', 'job')).toBeUndefined();
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
