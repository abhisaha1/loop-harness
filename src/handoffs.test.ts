import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openHandoffs } from './handoffs';
it('persists and refreshes selected handoffs across restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'handoff-'));
  try {
    const path = join(dir, 'db');
    const value = {
      summary: 'summary',
      nextActions: ['next'],
      artifactIds: ['a'],
      questions: ['why?'],
    };
    let h = openHandoffs(path);
    h.save('w', 'r', 'j', value);
    h.save('w', 'r', 'synthesize', { ...value, summary: 'second step' });
    h.close();
    h = openHandoffs(path);
    expect(h.get('w', 'r', 'j')).toEqual(value);
    expect(h.list('w', 'r').map((item) => item.job)).toEqual(['j', 'synthesize']);
    expect(h.get('other', 'r', 'j')).toBeUndefined();
    h.save('w', 'r', 'j', { ...value, summary: 'refreshed summary' });
    expect(h.get('w', 'r', 'j')?.summary).toBe('refreshed summary');
    expect(() => h.save('w', 'r', 'k', { ...value, summary: 'x'.repeat(2001) })).toThrow();
    h.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
