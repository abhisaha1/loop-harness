import { expect, test, vi } from 'vitest';
import { workflow } from '../../packages/shared/index';
import type { SkillLibrary } from '../skills';
import type { Provider } from '../providers';
import { improvementFixture, success } from './workflow-test-fixture';

const base = {
  goal: 'Use verified inputs to produce a reliable result',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
};

test('revises skill guidance from a failed run and applies only after both replays pass', async () => {
  const graph = workflow.parse({
    ...base,
    id: 'sources',
    entry: 'discover',
    edges: [],
    nodes: [
      {
        id: 'discover',
        type: 'agent',
        provider: 'opencode',
        skill: 'sources-v1',
        instructions: 'Find direct source URLs.',
      },
    ],
  });
  const skill = {
    id: 'sources-v1',
    name: 'Discover sources',
    description: 'Help find sources',
    tools: [],
    content: 'Use the listing when a direct source cannot be found.',
  };
  const skills = {
    async get() {
      return skill;
    },
    async list() {
      return [skill];
    },
  } as unknown as SkillLibrary;
  const executor = vi.fn<Provider['run']>(async (prompt, _signal, tools) => {
    expect(tools).toEqual([]);
    const supported =
      prompt.includes('canonical article URL') || prompt.includes('known direct source');
    return supported
      ? { status: 'success', summary: 'https://example.com/article' }
      : { status: 'failed', summary: 'Only a listing URL was found.' };
  });
  const judge = vi.fn<Provider['run']>(async (prompt) => {
    if (prompt.includes('Score this replay'))
      return success({ passed: true, score: 95, reason: 'Used a direct article URL.' });
    expect(prompt).toContain('Only a listing URL was found.');
    return success({
      reason: 'The attached skill permits listing URLs.',
      recommendation: {
        evidenceId: 'output-1.1',
        change: {
          kind: 'revise_skill',
          step: 'discover',
          mode: 'replace',
          instructions: 'Find and return the canonical article URL.',
        },
      },
    });
  });
  const fx = improvementFixture(
    graph,
    { run: judge },
    { skills, providers: { opencode: { run: executor } } },
  );
  try {
    const target = fx.recorded('failed', { summary: 'Only a listing URL was found.' });
    const good = fx.recorded('succeeded', { summary: 'Found a direct URL.' });
    const proposed = await fx.request('', { runId: target });
    expect(proposed.status).toBe(200);
    const { review } = await proposed.json();
    const decision = { runId: target, reviewId: review.id, accept: true };
    expect(review.recommendation.evidenceKind).toBe('failure');
    expect((await fx.request('/decision', decision)).status).toBe(409);
    expect(fx.versions.head(graph.id)).toBe(fx.version);
    const tested = await fx.request('/test', {
      ...decision,
      regressionRunId: good,
      inputs: { target: 'listing page', regression: 'known direct source' },
    });
    expect(tested.status).toBe(200);
    expect((await tested.json()).review.test).toMatchObject({
      passed: true,
      case: { before: { passed: false }, after: { passed: true, score: 95 } },
      regression: { before: { passed: true }, after: { passed: true } },
    });
    const applied = await fx.request('/decision', decision);
    expect(applied.status).toBe(200);
    const updated = (await applied.json()).applied;
    expect(updated.graph.nodes[0].skillRevision).toMatchObject({
      source: skill.id,
      mode: 'replace',
    });
    expect(fx.versions.head(graph.id)).toBe(updated.version);
    expect(fx.versions.get(graph.id, fx.version)).toEqual(graph);
    expect(executor).toHaveBeenCalledTimes(4);
  } finally {
    await fx.close();
  }
});
