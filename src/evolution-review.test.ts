import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openArtifacts } from './artifacts';
import { configureEvolution } from './evolution-config';
import { openMemory } from './memory';
import type { Provider } from './providers';
import { registerRuntimeRoutes } from './routes/runtime';
import { openRunHistory } from './run-history';
import { createRuntime } from './runtime/runtime';
import { openScheduler } from './scheduler';
import { openVersions } from './versions';

test('reviews a tool-enabled workflow from its saved run without granting tools or changing the graph', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'recorded-review-'));
  const path = join(dir, 'loop.sqlite');
  const versions = openVersions(path);
  const history = openRunHistory(path);
  const artifacts = openArtifacts(path, join(dir, 'artifacts'));
  const memory = openMemory(path);
  const graph = workflow.parse({
    id: 'research',
    goal: 'Find recent sources',
    metric: { name: 'quality', direction: 'maximize' },
    status: 'active',
    schedule: { type: 'manual' },
    entry: 'research',
    nodes: [
      {
        id: 'research',
        type: 'agent',
        provider: 'opencode',
        skill: 'browser',
        capabilities: ['browser'],
        instructions: 'Collect sources',
        artifactName: 'result.json',
      },
    ],
    edges: [],
  });
  const version = versions.activate(graph, undefined, true);
  const run = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      reason: 'One item is unverified.',
      recommendation: {
        step: 'research',
        instructions: 'Collect and verify sources.',
        evidenceId: 'output-3',
        quote: 'An unverified article',
      },
    }),
  }));
  const controls = configureEvolution({}, path, { getModel: () => 'mock-review' });
  const runtime = createRuntime(versions, history, openScheduler(path), artifacts, {
    evolution: controls,
    memory,
    providers: { opencode: { run } },
  });
  const app = new Hono();
  registerRuntimeRoutes(app, versions, runtime, artifacts);
  const route = '/api/workflows/research/evolution/review';
  try {
    const runId = history.start(graph.id, version, 'research');
    const artifact = artifacts.save(
      graph.id,
      runId,
      'result.json',
      'application/json',
      Buffer.from(
        JSON.stringify({
          results: ['An unverified article'],
          workflow_learnings: ['Collect original publication dates.'],
        }),
      ),
    );
    history.record(
      runId,
      {
        nodeId: 'research',
        occurredAt: 1,
        state: 'input',
        summary: 'Starting',
        input: 'Recorded prompt',
        artifacts: [],
      },
      'running',
      'research',
    );
    history.record(
      runId,
      {
        nodeId: 'research',
        occurredAt: 2,
        state: 'succeeded',
        summary: 'Saved article results',
        artifacts: [artifact.id],
      },
      'succeeded',
    );
    memory.add(graph.id, 'manual', 'Check the source first.');

    const response = await app.request(route, {
      method: 'POST',
      body: JSON.stringify({ version }),
    });
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.review).toMatchObject({
      runId,
      recommendation: {
        currentInstructions: 'Collect sources',
        instructions: 'Collect and verify sources.',
        evidenceKind: 'JSON artifact',
      },
    });
    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0]).toHaveLength(2);
    const prompt = run.mock.calls[0][0];
    expect(prompt).toContain('Recorded prompt');
    expect(prompt).toContain('Check the source first.');
    expect(prompt).toContain('Collect original publication dates.');
    expect(versions.head(graph.id)).toBe(version);
    expect(controls.history.listExperiments(graph.id)).toHaveLength(0);
    expect(await (await app.request(route)).json()).toEqual(result);
    expect(
      (await app.request(route, { method: 'POST', body: JSON.stringify({ version: 'stale' }) }))
        .status,
    ).toBe(409);
    expect(run).toHaveBeenCalledOnce();
  } finally {
    await runtime.close();
    versions.close();
    history.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
