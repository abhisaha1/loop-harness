import { test, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRunHistory } from './run-history';

test('run identity, pinned version and events survive restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-'));
  try {
    const file = join(dir, 'history.db');
    let history = openRunHistory(file);
    const id = history.start('letterpad', 'v1', 'collect', 100);
    history.record(
      id,
      {
        nodeId: 'collect',
        state: 'ready',
        summary: 'fresh metrics',
        occurredAt: 110,
        artifacts: ['artifact-1'],
      },
      'running',
      'rank',
    );
    history.close();
    history = openRunHistory(file);
    expect(history.get(id)?.version).toBe('v1');
    expect(history.get(id)?.currentNode).toBe('rank');
    expect(history.events(id)[0].artifacts).toEqual(['artifact-1']);
    history.record(
      id,
      {
        nodeId: 'rank',
        state: 'succeeded',
        summary: 'brief ready',
        occurredAt: 120,
        artifacts: [],
      },
      'succeeded',
    );
    expect(history.list('letterpad')[0].finishedAt).toBe(120);
    expect(() =>
      history.record(
        id,
        {
          nodeId: 'rank',
          state: 'succeeded',
          summary: 'duplicate',
          occurredAt: 121,
          artifacts: [],
        },
        'succeeded',
      ),
    ).toThrow('not writable');
    history.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
