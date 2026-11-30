import { it, expect, vi } from 'vitest';
import { createToolGateway, hashToken } from './mcp-tools';
it('derives scope from credentials and denies unauthorized tools and input', async () => {
  const handler = vi.fn(async (w: string) => w);
  const call = createToolGateway(
    [{ tokenHash: hashToken('secret'), workflow: 'w1', tools: ['search_memory'] }],
    {
      read_artifact: handler,
      search_memory: handler,
      request_run: handler,
      propose_mutation: handler,
    },
  );
  expect(await call('secret', 'search_memory', { query: 'agent' })).toBe('w1');
  await expect(call('wrong', 'search_memory', { query: 'agent' })).rejects.toThrow('Unauthorized');
  await expect(call('secret', 'request_run', {})).rejects.toThrow('Forbidden');
  await expect(
    call('secret', 'search_memory', { query: 'agent', workflow: 'w2' }),
  ).rejects.toThrow();
  expect(handler).toHaveBeenCalledTimes(1);
});
