import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { configureEvolution } from './evolution-config';
import { decideReview } from './runtime/evolution-review-decision';
import { openVersions } from './versions';
import { validateReviewChange } from './evolution-review-change';
import { reviewRecordedRun } from './evolution-review';
import type { Provider } from './providers';

const graph = workflow.parse({
  id: 'w',
  goal: 'Summarize research',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'research',
  nodes: [
    {
      id: 'research',
      type: 'agent',
      provider: 'opencode',
      capabilities: ['browser'],
      skill: 'browser-skill',
      instructions: 'Collect sources',
    },
    {
      id: 'summary',
      type: 'agent',
      provider: 'opencode',
      capabilities: ['browser'],
      skill: 'browser-skill',
      instructions: 'Check the sources',
      artifactName: 'result.json',
    },
  ],
  edges: [{ from: 'research', to: 'summary' }],
});

test('proposes coordinated limits and a handoff while preserving browser access', async () => {
  const change = {
    kind: 'configure_agents',
    steps: [
      { step: 'research', artifactName: 'evidence.json', maxOutputChars: 4000 },
      { step: 'summary', maxToolCalls: 8, instructions: 'Browse if evidence is missing.' },
    ],
  };
  const run = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      reason: 'Reduce duplicate browsing.',
      recommendation: { change, evidenceId: 'output-1.1' },
    }),
  }));
  const review = await reviewRecordedRun(
    { run },
    graph,
    'run-1',
    {
      sources: [
        {
          id: 'output-1',
          step: 'summary',
          kind: 'tool activity',
          text: '12 recorded tool events.',
          context: { clippedForReview: false, captureLimitReached: false },
        },
      ],
      learnings: [],
    },
    new AbortController().signal,
  );
  expect(run.mock.calls[0][0]).toContain('"capabilities":["browser"]');
  expect(run.mock.calls[0][0]).toContain('"maxToolCalls":48');
  expect(review.recommendation?.quote).toBe('12 recorded tool events.');
  expect(review.recommendation?.preview.agentSettings).toMatchObject([
    {
      step: 'research',
      settings: [
        { currentValue: 'None', suggestedValue: 'evidence.json' },
        { currentValue: 24000, suggestedValue: 4000 },
      ],
    },
    {
      step: 'summary',
      settings: [{ currentValue: 48, suggestedValue: 8 }],
      instructions: 'Browse if evidence is missing.',
    },
  ]);
  const updated = validateReviewChange(graph, review.recommendation?.change).graph;
  expect(updated.edges).toEqual(graph.edges);
  expect(updated.nodes).toEqual([
    { ...graph.nodes[0], artifactName: 'evidence.json', maxOutputChars: 4000 },
    { ...graph.nodes[1], maxToolCalls: 8, instructions: 'Browse if evidence is missing.' },
  ]);
});

test.each([
  [[{ step: 'research', artifactName: 'result.json' }], 'already in use'],
  [[{ step: 'summary', artifactName: 'other.json' }], 'rename a declared'],
  [[{ step: 'research', maxToolCalls: 256 }], 'invalid format'],
  [[{ step: 'research', artifactName: '../other.json' }], 'invalid format'],
  [[{ step: 'research', capabilities: ['scripts'] }], 'available capabilities'],
  [[{ step: 'research', maxToolCalls: 48 }], 'match the current step'],
  [
    [
      { step: 'research', maxToolCalls: 4 },
      { step: 'research', maxToolCalls: 6 },
    ],
    'more than once',
  ],
  [[{ step: 'absent', maxToolCalls: 4 }], 'existing agent step'],
])('rejects invalid patches %j', (steps, error) => {
  expect(() => validateReviewChange(graph, { kind: 'configure_agents', steps })).toThrow(error);
});

test('applying a settings review atomically versions the graph with browser grants intact', () => {
  const directory = mkdtempSync(join(tmpdir(), 'settings-review-'));
  const path = join(directory, 'loop.sqlite');
  const store = openVersions(path);
  const controls = configureEvolution({}, path, { getModel: () => 'mock-review' });
  try {
    const version = store.activate(graph, undefined, true);
    const { change, preview } = validateReviewChange(graph, {
      kind: 'configure_agents',
      steps: [
        { step: 'research', artifactName: 'evidence.json' },
        { step: 'summary', maxToolCalls: 6 },
      ],
    });
    controls.history.record({
      workflow: graph.id,
      version,
      decision: 'review_suggestion',
      experiment: {
        runId: 'run-1',
        reason: 'Reduce repeated visits.',
        recommendation: {
          change,
          preview,
          evidenceStep: 'summary',
          evidenceKind: 'tool activity',
          quote: '12 recorded tool events.',
          evidenceContext: { clippedForReview: false, captureLimitReached: false },
        },
      },
    });
    const pending = controls.history.latestReview(graph.id, version)!;
    expect(store.head(graph.id)).toBe(version);
    expect(pending.decision).toBeNull();

    const result = decideReview({
      id: graph.id,
      version,
      reviewId: pending.id,
      accept: true,
      store,
      controls,
      canApply: () => true,
      validate: () => {},
    });
    expect(result.applied).not.toBeNull();
    expect(store.head(graph.id)).toBe(result.applied?.version);
    expect(result.applied?.graph.nodes).toEqual([
      { ...graph.nodes[0], artifactName: 'evidence.json' },
      { ...graph.nodes[1], maxToolCalls: 6 },
    ]);
    expect(store.get(graph.id, version)).toEqual(graph);
  } finally {
    controls.history.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
