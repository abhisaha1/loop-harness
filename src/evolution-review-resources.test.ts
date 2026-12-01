import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { reviewRecordedRun } from './evolution-review';
import { validateReviewChange } from './evolution-review-change';
import type { ReviewResources } from './evolution-review-resources';
import type { Provider } from './providers';
import { configureEvolution } from './evolution-config';
import { openVersions } from './versions';
import { decideReview } from './runtime/evolution-review-decision';

const graph = workflow.parse({
  id: 'w',
  goal: 'Find recent articles',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'research',
  nodes: [
    {
      id: 'research',
      type: 'agent',
      provider: 'opencode',
      instructions: 'Find articles',
      capabilities: ['browser'],
    },
  ],
  edges: [],
});
const resources: ReviewResources = {
  skills: [
    {
      id: 'source-skill',
      name: 'Source discovery',
      description: 'Find direct source URLs.',
      tools: ['Bash'],
    },
  ],
  capabilities: [
    {
      id: 'browser',
      available: true,
      name: 'Interactive browser',
      description: '',
      tools: ['Bash'],
    },
    { id: 'scripts', available: true, name: 'Scripts', description: '', tools: ['run_command'] },
  ],
};
const change = {
  kind: 'add_step',
  step: 'discover',
  before: 'research',
  instructions: 'Find direct article URLs and hand them to Research.',
  downstreamInstructions: 'Use the URLs from Discover and verify their contents.',
  skill: 'source-skill',
  capabilities: ['browser'],
};

test('reviews a tool-backed discovery step with an installed skill and a downstream handoff', async () => {
  const run = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      reason: 'The listing did not provide article URLs.',
      recommendation: { evidenceId: 'item.1', change },
    }),
  }));
  const result = await reviewRecordedRun(
    { run },
    graph,
    'run',
    {
      sources: [
        {
          id: 'item',
          step: 'research',
          kind: 'step output',
          text: 'Article URLs were missing.',
          context: { clippedForReview: false, captureLimitReached: false },
        },
      ],
      learnings: [],
    },
    AbortSignal.timeout(1000),
    resources,
  );
  expect(run.mock.calls[0][0]).toContain('"name":"Source discovery"');
  expect(run.mock.calls[0][0]).not.toContain('"id":"scripts"');
  expect(result.recommendation?.preview).toMatchObject({
    entry: 'discover',
    addedEdges: [{ from: 'discover', to: 'research', when: 'always' }],
    agentSettings: [
      {
        step: 'discover',
        settings: [
          { suggestedValue: 'Source discovery (source-s)' },
          { suggestedValue: 'Interactive browser' },
        ],
      },
      { step: 'research', instructions: change.downstreamInstructions },
    ],
  });
  const planned = validateReviewChange(graph, change, resources);
  expect(planned.graph.nodes).toMatchObject([
    { id: 'research', instructions: change.downstreamInstructions },
    { id: 'discover', skill: 'source-skill', capabilities: ['browser'] },
  ]);
});

test.each([
  [{ skill: 'uninstalled' }, 'must be installed'],
  [{ capabilities: [] }, 'requires tools'],
  [{ capabilities: ['browser', 'scripts'] }, 'already granted'],
])('rejects unusable or out-of-scope resources', (patch, message) => {
  expect(() => validateReviewChange(graph, { ...change, ...patch }, resources)).toThrow(message);
});

test('proposes attaching an installed skill to an existing agent', () => {
  const result = validateReviewChange(
    graph,
    {
      kind: 'configure_agents',
      steps: [{ step: 'research', skill: 'source-skill' }],
    },
    resources,
  );
  expect(result.graph.nodes[0]).toMatchObject({ skill: 'source-skill' });
  expect(result.preview.agentSettings?.[0].settings[0].label).toBe('Installed skill');
});

test('checks resource availability again at approval before creating a workflow version', () => {
  const temp = mkdtempSync(join(tmpdir(), 'evolution-resources-'));
  const path = join(temp, 'loop.sqlite');
  const store = openVersions(path);
  const controls = configureEvolution({}, path, { getModel: () => 'mock-review' });
  try {
    const version = store.activate(graph, undefined, true);
    const plan = validateReviewChange(graph, change, resources);
    controls.history.record({
      workflow: graph.id,
      version,
      decision: 'review_suggestion',
      experiment: {
        runId: 'run',
        reason: 'Give research direct URLs.',
        recommendation: {
          change: plan.change,
          preview: plan.preview,
          evidenceStep: 'research',
          evidenceKind: 'step output',
          quote: 'Article URLs were missing.',
          evidenceContext: { clippedForReview: false, captureLimitReached: false },
        },
      },
    });
    const review = controls.history.latestReview(graph.id, version)!;
    const approval = {
      id: graph.id,
      version,
      reviewId: review.id,
      accept: true,
      store,
      controls,
      canApply: () => true,
      validate: () => {},
    };
    expect(() => decideReview({ ...approval, catalog: { ...resources, skills: [] } })).toThrow(
      'must be installed',
    );
    expect(store.head(graph.id)).toBe(version);
    expect(() => decideReview({ ...approval, catalog: resources })).toThrow(
      'pass both replay checks',
    );
    expect(store.head(graph.id)).toBe(version);
  } finally {
    controls.history.close();
    store.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
