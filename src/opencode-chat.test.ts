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
    describeCall: () => 'snapshot',
    onEvent: vi.fn(),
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
  expect(tool.onEvent).toHaveBeenCalledWith(
    expect.stringMatching(
      /^Bash snapshot completed\. \d+ ms · 19 chars · budget 19\/48000 chars\.$/,
    ),
    undefined,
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
