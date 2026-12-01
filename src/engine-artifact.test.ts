import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { start, step } from './engine';
import type { Provider } from './providers';

const graph = workflow.parse({
  id: 'test',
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
      instructions: 'Gather verified facts.',
      artifactName: 'evidence.json',
      maxOutputChars: 4000,
    },
    { id: 'next', type: 'agent', provider: 'opencode', instructions: 'Summarize prior evidence.' },
  ],
  edges: [{ from: 'research', to: 'next' }],
});

test('repairs malformed artifact JSON once without repeating tool actions and forwards the saved artifact', async () => {
  const output = { items: [{ url: 'https://example.test/article', fact: 'One verified item' }] };
  const json = JSON.stringify(output);
  const initial = json.slice(0, -1);
  const run = vi
    .fn<Provider['run']>()
    .mockResolvedValueOnce({ status: 'success', summary: initial })
    .mockResolvedValueOnce({ status: 'success', summary: json })
    .mockResolvedValueOnce({ status: 'success', summary: 'Synthesis complete' });
  const tool = { name: 'browser', description: 'Read page', parameters: {}, execute: vi.fn() };
  const save = vi.fn<(name: string, media: string, bytes: Buffer) => string>(() => 'artifact-1');
  const options = {
    now: 0,
    signal: AbortSignal.timeout(1000),
    providers: { opencode: { run } },
    toolsForAgent: () => [tool],
    saveAgentOutput: save,
    readArtifacts: (ids: string[]) =>
      ids.map(() => ({ name: 'evidence.json', content: save.mock.calls[0][2].toString() })),
  };
  const result = await step(graph, 'v1', start(graph, 'v1'), options);
  expect(result.state).toBe('ready');
  expect(result.action?.summary).toContain('JSON formatting repaired');
  expect(run.mock.calls[0][0]).toContain('exactly one complete JSON value');
  expect(run.mock.calls[0][2]).toEqual([tool]);
  expect(run.mock.calls[1][0]).toContain(initial);
  expect(run.mock.calls[1][2]).toEqual([]);
  expect(run.mock.calls[1][3]).toEqual({ maxOutputChars: 4000 });
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0].slice(0, 2)).toEqual(['evidence.json', 'application/json']);
  expect(JSON.parse(save.mock.calls[0][2].toString())).toEqual(output);
  const next = await step(graph, 'v1', result.cursor, options);
  expect(next.state).toBe('succeeded');
  expect(run.mock.calls[2][0]).toContain('evidence.json:');
  expect(run.mock.calls[2][0]).toContain(output.items[0].url);
});

test('blocks once with a specific error if the formatting pass cannot produce JSON', async () => {
  const run = vi
    .fn<Provider['run']>()
    .mockResolvedValue({ status: 'success', summary: 'No JSON here.' });
  const save = vi.fn();
  const result = await step(graph, 'v1', start(graph, 'v1'), {
    now: 0,
    signal: AbortSignal.timeout(1000),
    providers: { opencode: { run } },
    saveAgentOutput: save,
  });
  expect(result.state).toBe('blocked');
  expect(result.cursor.summary).toContain('after a formatting-only retry');
  expect(run).toHaveBeenCalledTimes(2);
  expect(save).not.toHaveBeenCalled();
});
