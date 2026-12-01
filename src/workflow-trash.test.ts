import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openArtifacts } from './artifacts';
import { registerWorkflowRoutes } from './routes/workflows';
import { openRunHistory } from './run-history';
import { createRuntime } from './runtime/runtime';
import { openScheduler } from './scheduler';
import { openVersions } from './versions';

test('Trash blocks running workflows, cancels queued runs, and restores paused with history intact', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'workflow-trash-'));
  const path = join(temp, 'db.sqlite');
  const store = openVersions(path);
  const history = openRunHistory(path);
  const artifacts = openArtifacts(path, join(temp, 'artifacts'));
  const queue = openScheduler(path);
  const runtime = createRuntime(store, history, queue, artifacts);
  const app = new Hono();
  registerWorkflowRoutes(app, store, runtime);
  const graph = workflow.parse({
    id: 'test',
    goal: 'Read',
    metric: { name: 'quality', direction: 'maximize' },
    status: 'active',
    schedule: { type: 'manual' },
    entry: 'read',
    nodes: [{ id: 'read', type: 'agent', provider: 'mock', instructions: 'Read' }],
    edges: [],
  });
  const version = store.activate(graph, undefined, true);
  const toggle = (archived: boolean) =>
    app.request('/api/workflows/test/trash', {
      method: 'POST',
      body: JSON.stringify({ version, archived }),
    });
  try {
    queue.runtime.register(graph, version, Date.now());
    const runningId = queue.runtime.enqueue(graph, Date.now(), true)!;
    const claim = queue.claim(Date.now())!;
    expect(claim.id).toBe(runningId);
    expect((await toggle(true)).status).toBe(409);
    expect(store.isArchived(graph.id)).toBe(false);
    queue.transition(claim.id, claim.lease, 'succeeded');
    const queuedId = queue.runtime.enqueue(graph, Date.now(), true)!;
    const artifact = artifacts.save(
      graph.id,
      runningId,
      'output.txt',
      'text/plain',
      Buffer.from('receipt'),
    );

    const deleted = await toggle(true);
    expect(deleted.status).toBe(200);
    expect((await deleted.json()).archived).toBe(true);
    expect(await (await app.request('/api/workflows')).json()).toEqual([]);
    expect(await (await app.request('/api/workflows?trash=include')).json()).toMatchObject([
      { archived: true },
    ]);
    expect(history.get(queuedId)?.state).toBe('cancelled');
    expect(runtime.enqueue(graph.id)).toBeUndefined();
    expect(artifacts.get(graph.id, artifact.id)?.bytes.toString()).toBe('receipt');
    expect((await toggle(false)).status).toBe(200);
    expect(store.head(graph.id)).toBe(version);
    expect(runtime.state(graph.id)?.paused).toBe(true);
  } finally {
    await runtime.close();
    history.close();
    store.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
