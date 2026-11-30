import { test, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openManualRuns } from './manual';
test('isolated manual run and scoped handoff', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-manual-'));
  const m = openManualRuns(join(dir, 'db'));
  try {
    const id = m.submit('a', 'job', { text: 'hello' });
    expect(await m.run('a', id, new AbortController().signal)).toBe(true);
    expect(m.history('a')[0].summary).toBe('hello');
    expect(m.history('b')).toEqual([]);
    expect(() => m.submit('b', 'job', { priorRunId: id })).toThrow();
    m.submit('a', 'other', { priorRunId: id });
    expect(m.history('a')).toHaveLength(2);
  } finally {
    m.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
