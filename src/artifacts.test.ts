import { it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArtifacts } from './artifacts';
it('isolates artifacts and detects traversal and corruption', () => {
  const dir = mkdtempSync(join(tmpdir(), 'artifacts-'));
  const a = openArtifacts(join(dir, 'db'), join(dir, 'files'));
  try {
    const x = a.save('w', 'r', 'note.txt', 'text/plain', Buffer.from('hello'));
    expect(a.get('w', x.id)?.bytes.toString()).toBe('hello');
    expect(a.get('other', x.id)).toBeUndefined();
    expect(a.get('w', '../db')).toBeUndefined();
    expect(() => a.save('w', 'r', '../bad', 'text/plain', Buffer.from('x'))).toThrow();
    writeFileSync(join(dir, 'files', x.id), 'tampered');
    expect(() => a.get('w', x.id)).toThrow('integrity');
  } finally {
    a.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
