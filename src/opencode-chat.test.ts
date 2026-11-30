import { expect, test, vi } from 'vitest';
import { openCodeProvider } from './opencode-provider';

const requestText =
  '<｜DSML｜function_calls><｜DSML｜invoke name="Bash"><｜DSML｜parameter name="command">agent-browser snapshot<｜DSML｜/invoke><｜DSML｜/function_calls>';

test('executes a granted tool returned in a DSML function block', async () => {
  const tool = {
    name: 'Bash',
    description: 'Run agent-browser commands only.',
    parameters: { type: 'object', properties: { command: { type: 'string' } } },
    execute: vi.fn(async () => 'Page title: Example'),
  };
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: requestText } }] })),
    )
    .mockImplementationOnce(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.messages.at(-1)).toMatchObject({
        role: 'tool',
        tool_call_id: 'dsml-0',
        content: 'Page title: Example',
      });
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Browser inspection complete.' } }] }),
      );
    });
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Inspect the open page',
    new AbortController().signal,
    [tool],
  );
  expect(result).toEqual({ status: 'success', summary: 'Browser inspection complete.' });
  expect(tool.execute).toHaveBeenCalledWith(
    { command: 'agent-browser snapshot' },
    expect.any(AbortSignal),
  );
  const body = JSON.parse(String(request.mock.calls[0][1]?.body));
  expect(body.messages[0].role).toBe('system');
  expect(body.messages[0].content).toContain('Tools granted to this step');
});

test('does not execute a DSML function unless the step granted a matching tool', async () => {
  const execute = vi.fn();
  const request = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify({ choices: [{ message: { content: requestText } }] })),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Inspect the open page',
    new AbortController().signal,
    [{ name: 'workspace_read', description: 'Read files', parameters: {}, execute }],
  );
  expect(result.status).toBe('blocked');
  expect(result.summary).toContain('not granted');
  expect(execute).not.toHaveBeenCalled();
});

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
