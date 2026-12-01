import { expect, test, vi } from 'vitest';
import { workflow } from '../../packages/shared/index';
import type { Provider } from '../providers';
import { start, step, type StepOptions } from '../engine';
import { runArtifactReader } from '../execution/run-artifacts';

const graph = workflow.parse({
  id: 'report',
  goal: 'Report the page view count',
  metric: { name: 'accuracy', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'collect',
  nodes: [
    {
      id: 'collect',
      type: 'agent',
      instructions: 'Collect usage',
      provider: 'mock',
      artifactName: 'usage.json',
    },
    { id: 'report', type: 'agent', instructions: 'Report usage', provider: 'mock' },
  ],
  edges: [
    {
      from: 'collect',
      to: 'report',
      when: 'always',
      handoff: {
        mode: 'fields',
        source: { kind: 'artifact', name: 'usage.json' },
        fields: [{ name: 'page_views', type: 'number', path: '/pageview' }],
      },
    },
  ],
});

test('maps a named artifact beyond the summary limit and blocks a receiver if its input is missing', async () => {
  const send = vi.fn<Provider['run']>();
  const recordMappedHandoff = vi.fn();
  const handoffMapper = vi.fn();
  const artifacts = new Map<string, { bytes: Buffer; metadata: { name: string; run: string } }>();
  const options: StepOptions = {
    now: 1,
    signal: AbortSignal.timeout(1000),
    providers: { mock: { run: send } },
    recordMappedHandoff,
    handoffMapper,
    readArtifacts: runArtifactReader((id) => artifacts.get(id), 'this-run'),
    saveAgentOutput: (name, _media, bytes) => {
      artifacts.set('artifact', { bytes, metadata: { name, run: 'this-run' } });
      return 'artifact';
    },
  };
  send
    .mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({ irrelevant: 'unrelated'.repeat(600), pageview: 1240 }),
    })
    .mockResolvedValueOnce({ status: 'success', summary: 'Report complete' });
  const first = await step(graph, 'v1', start(graph, 'v1'), options);
  expect(first.state).toBe('ready');
  expect(first.cursor.summary).toHaveLength(4000);
  const shipped = await step(graph, 'v1', first.cursor, options);
  expect(shipped.state).toBe('succeeded');
  expect(send.mock.calls[1][0]).toContain('{"page_views":1240}');
  expect(send.mock.calls[1][0]).not.toContain('unrelated');
  expect(handoffMapper).not.toHaveBeenCalled();
  expect(recordMappedHandoff).toHaveBeenCalledWith('report', 'collect', {
    ok: true,
    values: { page_views: 1240 },
  });

  artifacts.set('artifact', {
    bytes: Buffer.from('"pageview"'),
    metadata: { name: 'usage.json', run: 'this-run' },
  });
  const blocked = await step(graph, 'v1', first.cursor, options);
  expect(blocked.state).toBe('blocked');
  expect(blocked.cursor.summary).toContain(
    'Missing or invalid required fields: page_views (number)',
  );
  expect(send).toHaveBeenCalledTimes(2);

  artifacts.set('artifact', {
    bytes: Buffer.from('{"pageview":1240}'),
    metadata: { name: 'usage.json', run: 'different-run' },
  });
  expect(await step(graph, 'v1', first.cursor, options)).toMatchObject({
    state: 'blocked',
    cursor: { summary: expect.stringContaining('artifact is missing') },
  });
});
