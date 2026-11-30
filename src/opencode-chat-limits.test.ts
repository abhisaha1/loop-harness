import { expect, test, vi } from 'vitest';
import { openCodeProvider } from './opencode-provider';

test('allows more than nine sequential tool rounds before the final answer', async () => {
  let rounds = 0;
  const tool = {
    name: 'Bash',
    description: 'Read one page.',
    parameters: { type: 'object', properties: {} },
    execute: vi.fn(async () => 'Page read'),
  };
  const request = vi.fn<typeof fetch>(async () => {
    rounds++;
    return new Response(
      JSON.stringify({
        choices: [
          {
            message:
              rounds <= 10
                ? {
                    role: 'assistant',
                    tool_calls: [
                      {
                        id: `call-${rounds}`,
                        type: 'function',
                        function: { name: 'Bash', arguments: '{}' },
                      },
                    ],
                  }
                : { role: 'assistant', content: 'Finished reading ten pages.' },
          },
        ],
      }),
    );
  });
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Research the topic',
    new AbortController().signal,
    [tool],
  );
  expect(result).toEqual({ status: 'success', summary: 'Finished reading ten pages.' });
  expect(tool.execute).toHaveBeenCalledTimes(10);
});

test('requests a final summary when the configured tool budget is reached', async () => {
  let requestCount = 0;
  const tool = {
    name: 'Bash',
    description: 'Read one page.',
    parameters: { type: 'object', properties: {} },
    execute: vi.fn(async () => 'Read page one'),
  };
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    requestCount++;
    const body = JSON.parse(String(init?.body));
    if (requestCount === 1)
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'call-1',
                    type: 'function',
                    function: { name: 'Bash', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      );
    if (requestCount === 2)
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'call-2',
                    type: 'function',
                    function: { name: 'Bash', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      );
    expect(body.tools).toBeUndefined();
    expect(body.messages.at(-1).content).toContain('budget of 1');
    return new Response(
      JSON.stringify({
        choices: [{ message: { role: 'assistant', content: 'One page supports X.' } }],
      }),
    );
  });
  const provider = openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request });
  const result = await provider.run('Research one page', new AbortController().signal, [tool], {
    maxToolCalls: 1,
  });
  expect(result).toEqual({
    status: 'success',
    summary: 'Tool-call limit reached (1). Partial answer:\nOne page supports X.',
  });
  expect(tool.execute).toHaveBeenCalledTimes(1);
});

test('preserves final JSON larger than the previous 4000-character truncation', async () => {
  const answer = JSON.stringify({ items: ['x'.repeat(6000)] });
  const request = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ choices: [{ message: { content: answer } }] })),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Return the requested artifact',
    new AbortController().signal,
    [],
    { maxOutputChars: 10000 },
  );
  expect(result).toEqual({ status: 'success', summary: answer });
});

test('reports an oversized final answer instead of truncating it', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'x'.repeat(5000) } }] })),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Return the requested artifact',
    new AbortController().signal,
    [],
    { maxOutputChars: 4000 },
  );
  expect(result.status).toBe('failed');
  expect(result.summary).toContain('exceeded its 4000-character limit');
  expect(result.summary).not.toContain('x'.repeat(100));
});

test('keeps bounded tool results available throughout a research run', async () => {
  let rounds = 0;
  const tool = {
    name: 'Bash',
    description: 'Read one result page.',
    parameters: { type: 'object', properties: {} },
    execute: vi.fn(async () => 'x'.repeat(3500)),
  };
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    rounds++;
    if (rounds === 5) {
      const results = body.messages.filter((item: { role: string }) => item.role === 'tool');
      expect(results).toHaveLength(4);
      expect(
        results
          .map((item: { content: string }) => item.content.length)
          .reduce((a: number, b: number) => a + b, 0),
      ).toBeGreaterThan(12000);
      expect(
        results.every((item: { content: string }) => !item.content.includes('output omitted')),
      ).toBe(true);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Finished.' } }] }));
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              tool_calls: [
                {
                  id: `page-${rounds}`,
                  type: 'function',
                  function: { name: 'Bash', arguments: '{}' },
                },
              ],
            },
          },
        ],
      }),
    );
  });
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Research the requested pages',
    new AbortController().signal,
    [tool],
    { maxToolCalls: 8, maxToolOutputChars: 20000 },
  );
  expect(result).toEqual({ status: 'success', summary: 'Finished.' });
  expect(tool.execute).toHaveBeenCalledTimes(4);
});
