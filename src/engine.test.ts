import { describe, it, expect } from 'vitest';
import { workflow } from '../packages/shared/index';
import { start, step } from './engine';
const graph = workflow.parse({
  id: 'w',
  goal: 'test',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'a',
  nodes: [
    { id: 'a', type: 'agent', provider: 'mock', instructions: 'hello' },
    { id: 't', type: 'timer', seconds: 2 },
  ],
  edges: [
    { from: 'a', to: 't' },
    { from: 't', to: 'a' },
  ],
});
describe('engine', () => {
  it('advances, waits and reaches a loop boundary', async () => {
    const signal = new AbortController().signal;
    const a = await step(graph, 'v1', start(graph, 'v1'), { now: 0, signal });
    expect(a.state).toBe('ready');
    const t = await step(graph, 'v1', a.cursor, { now: 0, signal });
    expect(t.state).toBe('waiting');
    expect(t.cursor.resumeAt).toBe(2000);
    expect((await step(graph, 'v1', t.cursor, { now: 1000, signal })).state).toBe('waiting');
    expect((await step(graph, 'v1', t.cursor, { now: 2000, signal })).state).toBe('boundary');
  });
  it('rejects version changes', async () => {
    await expect(
      step(graph, 'v2', start(graph, 'v1'), { now: 0, signal: new AbortController().signal }),
    ).rejects.toThrow('Pinned version');
  });
});
