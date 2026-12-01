import { expect, test, vi } from 'vitest';
import { handoffMapping, workflow } from '../../packages/shared/index';
import type { Provider } from '../providers';
import { validateReviewChange } from '../evolution-review-change';
import { savedGraphToEdges, serializeEdge } from '../workspace/handoff-edge';
import { insertWorkflowStep } from '../workspace/graph-editing';
import { improvementFixture, success } from './workflow-test-fixture';

const graph = workflow.parse({
  id: 'usage',
  goal: 'Report the page view count',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'collect',
  nodes: [
    { id: 'collect', type: 'agent', provider: 'opencode', instructions: 'Collect usage.' },
    { id: 'report', type: 'agent', provider: 'opencode', instructions: 'Report page_views.' },
  ],
  edges: [{ from: 'collect', to: 'report', when: 'always' }],
});
const handoff = handoffMapping.parse({
  mode: 'fields',
  source: { kind: 'summary' },
  fields: [{ name: 'page_views', type: 'number', path: '/pageview' }],
});
const change = { kind: 'map_handoff', from: 'collect', to: 'report', handoff };

test('keeps mapped handoffs in the saved graph and prevents silent rewiring', () => {
  const planned = validateReviewChange(graph, change);
  expect(planned.graph.edges).toEqual([{ from: 'collect', to: 'report', when: 'always', handoff }]);
  expect(planned.preview.addedEdges).toEqual([]);
  const edges = savedGraphToEdges(planned.graph);
  expect(edges.map(serializeEdge)).toEqual(planned.graph.edges);
  expect(insertWorkflowStep(edges, 'collect', 'transform', false)).toBe(edges);
  expect(() =>
    validateReviewChange(planned.graph, {
      kind: 'add_step',
      step: 'transform',
      before: 'report',
      instructions: 'Transform data.',
    }),
  ).toThrow('Edit the mapped handoff before changing its connection.');
});

test('previews and suggests a handoff, then tests and approves it through Evolution', async () => {
  const mapper = vi.fn();
  const executor = vi.fn<Provider['run']>(async (prompt) => {
    if (prompt.includes('Collect usage.'))
      return success(
        prompt.includes('known format') ? { pageview: 70, page_views: 70 } : { pageview: 1240 },
      );
    if (prompt.includes('"page_views":')) return { status: 'success', summary: 'Count verified.' };
    return { status: 'failed', summary: 'The page_views field was missing.' };
  });
  const judge = vi.fn<Provider['run']>(async (prompt) => {
    if (prompt.startsWith('Design a small handoff')) return success({ handoff });
    if (prompt.includes('Score this replay'))
      return success({ passed: true, score: 95, reason: 'Correct count.' });
    return success({
      reason: 'Map the count to the name used by the report step.',
      recommendation: { evidenceId: 'output-1.1', change },
    });
  });
  const fx = improvementFixture(
    graph,
    { run: judge },
    {
      providers: { opencode: { run: executor } },
      handoffMapper: mapper,
    },
  );
  try {
    const target = fx.recorded('failed', { summary: '{"pageview":1240}' });
    const good = fx.recorded('succeeded', { summary: '{"pageview":70,"page_views":70}' });
    const missing = fx.recorded('failed', { summary: 'pageview' });
    const preview = (input: object) =>
      fx.app.request('/api/workflows/usage/handoffs/preview', {
        method: 'POST',
        body: JSON.stringify({ from: 'collect', to: 'report', ...input }),
      });
    const mapped = await preview({ runId: target, handoff });
    expect(mapped.status).toBe(200);
    expect((await mapped.json()).preview.mapped).toContain('"page_views": 1240');
    expect(judge).not.toHaveBeenCalled();
    const blocked = await preview({ runId: missing, handoff });
    expect((await blocked.json()).preview.error).toContain('page_views (number)');
    const suggested = await preview({ runId: target });
    expect(suggested.status).toBe(200);
    expect((await suggested.json()).handoff).toEqual(handoff);

    const proposed = await fx.request('', { runId: target });
    expect(proposed.status).toBe(200);
    const { review } = await proposed.json();
    expect(review.recommendation.preview.mappedHandoff.sample.mapped).toContain(
      '"page_views": 1240',
    );
    const decision = { runId: target, reviewId: review.id, accept: true };
    expect((await fx.request('/decision', decision)).status).toBe(409);
    const tested = await fx.request('/test', {
      ...decision,
      regressionRunId: good,
      inputs: { target: 'new format', regression: 'known format' },
    });
    expect(tested.status).toBe(200);
    expect((await tested.json()).review.test).toMatchObject({
      passed: true,
      case: { before: { passed: false }, after: { passed: true } },
      regression: { before: { passed: true }, after: { passed: true } },
    });
    const applied = await fx.request('/decision', decision);
    expect(applied.status).toBe(200);
    expect((await applied.json()).applied.graph.edges[0].handoff).toEqual(handoff);
    expect(fx.versions.get(graph.id, fx.version)).toEqual(graph);
    expect(mapper).not.toHaveBeenCalled();
  } finally {
    await fx.close();
  }
});
