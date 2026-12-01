import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openArtifacts } from './artifacts';
import { configureEvolution } from './evolution-config';
import { openCodeProvider } from './opencode-provider';
import { registerRuntimeRoutes } from './routes/runtime';
import { openMemory } from './memory';
import { openRunHistory } from './run-history';
import { createRuntime } from './runtime/runtime';
import { openScheduler } from './scheduler';
import { openVersions } from './versions';

test('starts real workflow evolution from saved controls and promotes after a successful run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'evolution-controls-'));
  const path = join(dir, 'loop.sqlite');
  const versions = openVersions(path);
  const history = openRunHistory(path);
  const memory = openMemory(path);
  const artifacts = openArtifacts(path, join(dir, 'artifacts'));
  const graph = workflow.parse({
    id: 'test',
    goal: 'Answer the fixture',
    metric: { name: 'quality', direction: 'maximize' },
    status: 'active',
    schedule: { type: 'manual' },
    entry: 'agent',
    nodes: [{ id: 'agent', type: 'agent', provider: 'opencode', instructions: 'Original' }],
    edges: [],
  });
  const version = versions.activate(graph, undefined, true);
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    const input: string = body.messages[0].content;
    let summary = 'plain output';
    if (input.startsWith('You are a workflow optimization agent')) {
      summary = JSON.stringify({
        baseVersion: version,
        rationale: 'Check the fixture',
        entry: graph.entry,
        nodes: [{ ...graph.nodes[0], instructions: 'Improved' }],
        edges: graph.edges,
      });
    } else if (input.startsWith('Check whether the completed run outputs')) {
      expect(input).toContain('The summary omits the fix count.');
      summary = JSON.stringify({
        supported: true,
        step: 'agent',
        quote: 'Several fixes shipped.',
        reason: 'The output lacks the exact count.',
      });
    } else if (body.model === 'judge-model') {
      summary = JSON.stringify({
        score: input.includes('Improved output') ? 100 : 70,
        passed: true,
      });
    } else if (input.startsWith('Improved')) {
      expect(input).toContain('Example fixture');
      summary = 'Improved output';
    }
    return Response.json({ choices: [{ message: { content: summary } }] });
  });
  const controls = configureEvolution(
    { OPENCODE_API_KEY: 'mock-key' },
    path,
    { getModel: () => 'writer-model' },
    (model) => openCodeProvider({ apiKey: 'mock-key', model, request }),
  );
  const runtime = createRuntime(versions, history, openScheduler(path), artifacts, {
    evolution: controls,
    memory,
    providers: {
      opencode: { run: async () => ({ status: 'success', summary: 'Several fixes shipped.' }) },
    },
  });
  const app = new Hono();
  registerRuntimeRoutes(app, versions, runtime, artifacts);
  const base = '/api/workflows/test';
  const route = base + '/evolution/settings';
  try {
    expect((await (await app.request(route)).json()).settings.enabled).toBe(false);
    expect(controls.forRun(graph)).toBeUndefined();
    const settings = {
      enabled: true,
      fixture: 'Example fixture',
      rubric: 'Reward improved output',
      judgeModel: 'judge-model',
    };
    expect(
      (await app.request(route, { method: 'PUT', body: JSON.stringify(settings) })).status,
    ).toBe(400);
    const learningId = memory.add(graph.id, 'manual', 'The summary omits the fix count.');
    const saved = await app.request(route, { method: 'PUT', body: JSON.stringify(settings) });
    expect(saved.status).toBe(200);
    expect((await app.request(base + '/run', { method: 'POST' })).status).toBe(202);
    await vi.waitFor(() => {
      expect(versions.head(graph.id)).not.toBe(version);
      expect(controls.history.list(graph.id)[0]?.decision).toBe('promoted');
    });
    const receipt = JSON.parse(String(controls.history.list(graph.id)[0].payload));
    expect(receipt.evidence).toMatchObject({
      learningId,
      step: 'agent',
      quote: 'Several fixes shipped.',
    });
    expect(request).toHaveBeenCalledTimes(6);
    const config = controls.forRun(graph);
    expect(config?.isCurrent()).toBe(true);
    controls.save(graph, { ...settings, enabled: false });
    expect(config?.isCurrent()).toBe(false);
    expect(controls.forRun(graph)).toBeUndefined();
  } finally {
    await runtime.close();
    versions.close();
    history.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
