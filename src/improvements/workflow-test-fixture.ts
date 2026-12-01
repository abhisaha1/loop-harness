import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Workflow } from '../../packages/shared/index';
import { Hono } from 'hono';
import type { Provider } from '../providers';
import { openArtifacts } from '../artifacts';
import { openRunHistory } from '../run-history';
import { openVersions } from '../versions';
import { openScheduler } from '../scheduler';
import { configureEvolution } from '../evolution-config';
import { createRuntime } from '../runtime/runtime';
import { registerRuntimeRoutes } from '../routes/runtime';

export function improvementFixture(
  graph: Workflow,
  judge: Provider,
  options: Parameters<typeof createRuntime>[4] = {},
) {
  const dir = mkdtempSync(join(tmpdir(), 'improvements-'));
  const db = join(dir, 'loop.sqlite');
  const versions = openVersions(db);
  const history = openRunHistory(db);
  const artifacts = openArtifacts(db, join(dir, 'artifacts'));
  const controls = configureEvolution({}, db, { getModel: () => 'mock' });
  const version = versions.activate(graph, undefined, true);
  const runtime = createRuntime(versions, history, openScheduler(db), artifacts, {
    evolution: controls,
    reviewProvider: judge,
    ...options,
  });
  const app = new Hono();
  registerRuntimeRoutes(app, versions, runtime, artifacts);
  const url = '/api/workflows/' + graph.id + '/evolution/review';

  function recorded(
    state: 'succeeded' | 'failed' | 'blocked',
    options: {
      nodeId?: string;
      outcome?: string;
      summary: string;
      snapshot?: unknown;
    },
  ) {
    const nodeId = options.nodeId ?? graph.entry;
    const id = history.start(graph.id, version, nodeId);
    const saved = options.snapshot
      ? [
          artifacts.save(
            graph.id,
            id,
            'google-metrics.json',
            'application/json',
            Buffer.from(JSON.stringify(options.snapshot)),
          ).id,
        ]
      : [];
    history.record(
      id,
      {
        nodeId,
        state: options.outcome ?? state,
        summary: options.summary,
        artifacts: saved,
        occurredAt: Date.now(),
      },
      state,
    );
    return id;
  }
  async function close() {
    await runtime.close();
    versions.close();
    history.close();
    rmSync(dir, { recursive: true, force: true });
  }
  function request(suffix: string, input: object) {
    return app.request(url + suffix, {
      method: 'POST',
      body: JSON.stringify({ version, ...input }),
    });
  }
  return { version, versions, history, controls, artifacts, recorded, close, request, app };
}

export function success(value: unknown) {
  return { status: 'success' as const, summary: JSON.stringify(value) };
}
