import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { createEvolutionEvaluator } from './evolution-evaluator';

const graph = workflow.parse({
  id: 'w',
  goal: 'Answer from the fixture',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'draft',
  schedule: { type: 'manual' },
  entry: 'agent',
  nodes: [{ id: 'agent', type: 'agent', provider: 'opencode', instructions: 'Summarize input' }],
  edges: [],
});
const fixture = 'Fixture input for the experiment';

test('gives the fixture to the first agent and the judge without granting tools', async () => {
  const signal = AbortSignal.timeout(1000);
  const executor = { run: vi.fn(async () => ({ status: 'success' as const, summary: 'summary' })) };
  const judge = {
    run: vi.fn(async () => ({
      status: 'success' as const,
      summary: '```json\n{"score":90,"passed":true}\n```',
    })),
  };
  await expect(
    createEvolutionEvaluator(executor, judge, 'Check the fixture')(graph, fixture, signal),
  ).resolves.toEqual({ score: 90, passed: true });
  expect(executor.run).toHaveBeenCalledWith(
    expect.stringContaining(fixture),
    signal,
    [],
    expect.any(Object),
  );
  expect(judge.run).toHaveBeenCalledWith(expect.stringContaining(fixture), signal);
});

test('rejects candidates with executor capabilities before calling a model', async () => {
  const run = vi.fn();
  const candidate = workflow.parse({
    ...graph,
    nodes: [{ ...graph.nodes[0], capabilities: ['browser'] }],
  });
  await expect(
    createEvolutionEvaluator({ run }, { run }, 'rubric')(candidate, fixture),
  ).rejects.toThrow('text-only');
  expect(run).not.toHaveBeenCalled();
});
