import { expect, test, vi } from 'vitest';
import { openCodeProvider } from './opencode-provider';

test('finishes with bounded evidence and skips remaining tools in a batch at the output limit', async () => {
  const answer = JSON.stringify({ items: ['One supported item'], shortfall: 4 });
  const execute = vi.fn(async () => 'x'.repeat(5000));
  const tool = { name: 'Bash', description: 'Read one page.', parameters: {}, execute };
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    if (body.tools) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                tool_calls: ['first', 'second'].map((id) => ({
                  id,
                  type: 'function',
                  function: { name: 'Bash', arguments: '{}' },
                })),
              },
            },
          ],
        }),
      );
    }
    const receipts = body.messages.filter((message: { role: string }) => message.role === 'tool');
    expect(receipts.map((message: { tool_call_id: string }) => message.tool_call_id)).toEqual([
      'first',
      'second',
    ]);
    expect(receipts[0].content).toBe(
      'x'.repeat(4000) + '\n[Tool output truncated at 4000 characters.]',
    );
    expect(receipts[1].content).toContain('skipped');
    expect(body.messages.at(-1).content).toContain('preserve the original requested format');
    return new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }));
  });
  const result = await openCodeProvider({ apiKey: 'key', model: 'kimi-k3', request }).run(
    'Collect sources and return JSON',
    new AbortController().signal,
    [tool],
    { maxToolOutputChars: 4000 },
  );
  expect(result).toEqual({ status: 'success', summary: answer });
  expect(request).toHaveBeenCalledTimes(2);
  expect(execute).toHaveBeenCalledOnce();
});
