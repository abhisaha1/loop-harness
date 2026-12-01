import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { openArtifacts } from './artifacts';
import { createCapabilityRegistry } from './executor/registry';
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
        change: {
          kind: 'update_prompt',
          step: 'research',
          instructions: 'Collect and verify sources.',
        },
        evidenceId: 'output-3.1',
        quote: 'A deliberately inaccurate model quote',
      },
    }),
  }));
  const controls = configureEvolution({}, path, { getModel: () => 'mock-review' });
  const runtime = createRuntime(versions, history, openScheduler(path), artifacts, {
    evolution: controls,
    memory,
    providers: { opencode: { run } },
    capabilities: createCapabilityRegistry([
      {
        id: 'browser',
        name: 'Browser',
        description: 'Tool access',
        tools: ['Bash'],
        available: true,
        createTools: () => [],
      },
    ]),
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
        preview: {
          currentInstructions: 'Collect sources',
          instructions: 'Collect and verify sources.',
        },
        evidenceKind: 'JSON artifact',
        quote: '{"results":["An unverified article"]}',
      },
    });
    expect(run).toHaveBeenCalledOnce();
    expect(run.mock.calls[0]).toHaveLength(2);
    const prompt = run.mock.calls[0][0];
    expect(prompt).toContain('Recorded prompt');
    expect(prompt).toContain('Check the source first.');
    expect(prompt).toContain('Collect original publication dates.');
    expect(versions.head(graph.id)).toBe(version);
    const choose = (reviewId: number, accept: boolean) =>
      app.request(route + '/decision', {
        method: 'POST',
        body: JSON.stringify({ version, reviewId, accept }),
      });
    const no = await choose(result.review.id, false);
    expect(no.status).toBe(200);
    expect((await no.json()).review.decision.choice).toBe('no');
    expect(versions.head(graph.id)).toBe(version);
    expect((await choose(result.review.id, true)).status).toBe(409);

    run.mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({
        reason: 'One item is unverified.',
        recommendation: {
          change: {
            kind: 'add_step',
            step: 'verify',
            after: 'research',
            instructions: 'Check the recorded sources.',
          },
          evidenceId: 'output-3.1',
          quote: 'A deliberately inaccurate model quote',
        },
      }),
    });
    const nextReview = await app.request(route, {
      method: 'POST',
      body: JSON.stringify({ version }),
    });
    const added = (await nextReview.json()).review;
    expect(added.recommendation.preview.addedEdges).toEqual([
      { from: 'research', to: 'verify', when: 'always' },
    ]);
    const yes = await choose(added.id, true);
    expect(yes.status).toBe(200);
    const approved = await yes.json();
    expect(approved.review.decision).toEqual({ choice: 'yes', version: approved.applied.version });
    expect(versions.head(graph.id)).toBe(approved.applied.version);
    const active = versions.get(graph.id, approved.applied.version);
    expect(active?.status).toBe('active');
    expect(active?.nodes[0]).toEqual(graph.nodes[0]);
    expect(active?.nodes[1]).toMatchObject({ id: 'verify', provider: 'opencode' });
    expect(active?.nodes[1]).not.toHaveProperty('capabilities');
    expect(active?.edges).toEqual([{ from: 'research', to: 'verify', when: 'always' }]);
    expect(controls.history.listExperiments(graph.id)).toHaveLength(0);
    expect((await choose(added.id, true)).status).toBe(409);
    expect((await (await app.request(route)).json()).review.decision.choice).toBe('yes');
  } finally {
    await runtime.close();
    versions.close();
    history.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
