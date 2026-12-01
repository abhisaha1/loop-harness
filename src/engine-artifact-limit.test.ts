import { expect, test, vi } from 'vitest';
import { workflow } from '../packages/shared/index';
import { agentArtifactContext } from './agent-artifact';
import { start, step } from './engine';
import { openCodeProvider } from './opencode-provider';

const graph = workflow.parse({
  id: 'w',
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
      maxToolOutputChars: 4000,
      maxOutputChars: 4000,
    },
  ],
  edges: [],
});
const toolCall = {
  id: 'read-1',
  type: 'function',
  function: { name: 'Bash', arguments: '{}' },
};

test('compacts an oversized final answer after tool output runs out, without reopening sources', async () => {
  const item = { url: 'https://example.test/article', fact: 'One verified item' };
  const draft = JSON.stringify({ items: [{ ...item, fact: item.fact.repeat(400) }] });
  const result = JSON.stringify({ items: [item] });
  const read = vi.fn(async () => 'x'.repeat(5000));
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { tool_calls: [toolCall] } }] }))
    .mockImplementationOnce(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.tools).toBeUndefined();
      expect(body.messages.at(-1).content).toContain('within 4000 characters');
      return Response.json({ choices: [{ message: { content: draft } }] });
    })
    .mockImplementationOnce(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.tools).toBeUndefined();
      expect(body.messages).toHaveLength(1);
      expect(body.messages[0].content).toContain(draft);
      expect(body.messages[0].content).toContain('within 4000 characters');
      return Response.json({ choices: [{ message: { content: result } }] });
    });
  const save = vi.fn<(name: string, media: string, bytes: Buffer) => string>(() => 'artifact');
  const outcome = await step(graph, 'v1', start(graph, 'v1'), {
    now: 0,
    signal: AbortSignal.timeout(1000),
    providers: { opencode: openCodeProvider({ apiKey: 'key', model: 'mock-model', request }) },
    toolsForAgent: () => [
      { name: 'Bash', description: 'Read page', parameters: {}, execute: read },
    ],
    saveAgentOutput: save,
  });
  expect(outcome.state).toBe('succeeded');
  expect(read).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledTimes(3);
  expect(JSON.parse(save.mock.calls[0][2].toString())).toEqual({ items: [item] });
});

test('removes JSON indentation before applying the handoff limit', () => {
  const value = { items: Array.from({ length: 60 }, () => ({ url: 'https://example.test' })) };
  const formatted = JSON.stringify(value, null, 2);
  expect(formatted.length).toBeLessThan(4000);
  const larger = { items: [...value.items, ...value.items.slice(0, 25)] };
  expect(JSON.stringify(larger, null, 2).length).toBeGreaterThan(4000);
  expect(agentArtifactContext('application/json', JSON.stringify(larger, null, 2))).toBe(
    JSON.stringify(larger),
  );
});
