import { expect, test, vi } from 'vitest';
import { openCodeProvider } from './opencode-provider';

test('calls the compatible API with the configured model and extracts its answer', async () => {
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    expect(init?.headers).toMatchObject({ authorization: 'Bearer oc_sk-test' });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: 'kimi-k3',
      messages: [{ role: 'user', content: 'Say hi' }],
    });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Hi!' } }] }));
  });
  const result = await openCodeProvider({
    apiKey: 'oc_sk-test',
    model: '',
    request,
  });
  result.setModel('kimi-k3');
  const response = await result.run('Say hi', new AbortController().signal);
  expect(response).toEqual({ status: 'success', summary: 'Hi!' });
  expect(request).toHaveBeenCalledOnce();
});

test('reports credit exhaustion and redacts credentials from API errors', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({ error: { message: 'Insufficient credits for api_key=oc_sk-secret123' } }),
        { status: 402 },
      ),
  );
  const result = await openCodeProvider({ apiKey: 'oc_sk-test', model: 'kimi-k2.6', request }).run(
    'Say hi',
    new AbortController().signal,
  );
  expect(result.status).toBe('blocked');
  expect(result.summary).toContain('credit limit');
  expect(result.summary).not.toContain('oc_sk-secret123');
});

test('identifies a retired model and points to model settings', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ error: { message: 'Model kimi-k2.6 has been deprecated.' } }), {
        status: 410,
      }),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k2.6', request }).run(
    'Say hi',
    new AbortController().signal,
  );
  expect(result.status).toBe('blocked');
  expect(result.summary).toContain('Choose an available model in AI Settings');
  expect(result.summary).toContain('deprecated');
});

test('surfaces a sanitized provider message for an unfamiliar rejection', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(JSON.stringify({ error: { message: 'context length exceeded' } }), {
        status: 400,
      }),
  );
  const result = await openCodeProvider({ apiKey: 'oc_sk-test', model: 'kimi-k2.6', request }).run(
    'Say hi',
    new AbortController().signal,
  );
  expect(result.summary).toContain('context length exceeded');
});

test('does not request the API when the key is missing', async () => {
  const request = vi.fn<typeof fetch>();
  const result = await openCodeProvider({ apiKey: '', model: 'kimi-k2.6', request }).run(
    'Say hi',
    new AbortController().signal,
  );
  expect(result.status).toBe('blocked');
  expect(request).not.toHaveBeenCalled();
});

test('executes a granted native tool call and continues until the model answers', async () => {
  const tool = {
    name: 'workspace_read',
    description: 'Read one file',
    parameters: { type: 'object', properties: { path: { type: 'string' } } },
    execute: vi.fn(async () => 'file contents'),
  };
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'call-1',
                    type: 'function',
                    function: { name: 'workspace_read', arguments: '{"path":"README.md"}' },
                  },
                ],
              },
            },
          ],
        }),
      ),
    )
    .mockImplementationOnce(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body.messages.at(-1)).toMatchObject({
        role: 'tool',
        tool_call_id: 'call-1',
        content: 'file contents',
      });
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Read complete.' } }] }),
      );
    });
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Read README.md',
    new AbortController().signal,
    [tool],
  );
  expect(result).toEqual({ status: 'success', summary: 'Read complete.' });
  expect(tool.execute).toHaveBeenCalledWith({ path: 'README.md' }, expect.any(AbortSignal));
  expect(request).toHaveBeenCalledTimes(2);
});

test('rejects ungranted model tool calls without executing them', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    id: 'call-unknown',
                    function: { name: 'run_shell', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      ),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Do work',
    new AbortController().signal,
    [],
  );
  expect(result.status).toBe('blocked');
  expect(result.summary).toContain('not granted');
});

test('blocks pseudo-tool requests returned as plain text', async () => {
  const request = vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            { message: { content: '<｜DSML｜ invoke name="Bash">agent-browser snapshot' } },
          ],
        }),
      ),
  );
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Inspect a page',
    new AbortController().signal,
    [],
  );
  expect(result.status).toBe('blocked');
  expect(result.summary).toContain('supported DSML function block');
});
