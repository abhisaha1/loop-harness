import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openActionLedger } from './action-ledger';
it('blocks ambiguous actions after restart and isolates workflows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
  try {
    const path = join(dir, 'db');
    let l = openActionLedger(path);
    expect(l.begin('a', '1', 'payload')).toBe('execute');
    l.close();
    l = openActionLedger(path);
    expect(l.begin('a', '1', 'payload')).toBe('blocked');
    expect(() => l.begin('a', '1', 'different')).toThrow();
    expect(l.begin('b', '1', 'payload')).toBe('execute');
    expect(l.finish('b', '1', 'ok')).toBe(true);
    expect(l.begin('b', '1', 'payload')).toBe('completed');
    l.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
