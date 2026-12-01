import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { openArtifacts } from './artifacts';
import { openMemory } from './memory';
import { openRunHistory } from './run-history';
import { registerRunLearningRoutes } from './routes/run-learnings';

test('shows artifact suggestions on their recorded run and saves only explicitly approved suggestions', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'loop-run-learnings-'));
  const path = join(temp, 'db.sqlite');
  const history = openRunHistory(path);
  const memory = openMemory(path);
  const artifacts = openArtifacts(path, join(temp, 'artifacts'));
  const app = new Hono();
  let archived = false;
  registerRunLearningRoutes(app, history, artifacts, memory, () => !archived);
  try {
    const run = history.start('w', 'v', 'research');
    const other = history.start('w', 'v', 'research');
    const body = 'Check the source publication date.';
    const artifact = artifacts.save(
      'w',
      run,
      'evidence.json',
      'application/json',
      Buffer.from(JSON.stringify({ workflow_learnings: [body, body, '', { body: 'Ignored' }] })),
    );
    history.record(
      run,
      {
        nodeId: 'research',
        state: 'succeeded',
        occurredAt: 2,
        summary: 'Saved',
        artifacts: [artifact.id],
      },
      'succeeded',
    );
    const path = '/api/workflows/w/runs/' + run + '/learnings';
    const list = async () => (await app.request(path)).json();
    const [suggestion] = await list();
    expect(await list()).toHaveLength(1);
    expect(suggestion).toMatchObject({
      step: 'research',
      artifact: 'evidence.json',
      body,
      saved: false,
    });
    expect(memory.list('w')).toEqual([]);
    expect(
      await (await app.request('/api/workflows/w/runs/' + other + '/learnings')).json(),
    ).toEqual([]);
    expect((await app.request(path.replace('/w/', '/unrelated/'))).status).toBe(404);

    const save = (id: string) =>
      app.request(path, { method: 'POST', body: JSON.stringify({ id }) });
    expect((await save('unknown')).status).toBe(404);
    archived = true;
    expect((await save(suggestion.id)).status).toBe(409);
    archived = false;
    const saved = await save(suggestion.id);
    expect(saved.status).toBe(201);
    expect(await (await save(suggestion.id)).json()).toEqual(await saved.json());
    const [record] = memory.list('w');
    expect(memory.list('w')).toHaveLength(1);
    expect(record).toMatchObject({ source: 'run:' + run, body });
    expect((await list())[0].saved).toBe(true);
  } finally {
    history.close();
    memory.close();
    artifacts.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
