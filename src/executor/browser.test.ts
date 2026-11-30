import { expect, test, vi } from 'vitest';
import { browserTool, tokenizeBrowserCommand } from './browser';

test('parses quoted agent-browser arguments without invoking a shell', () => {
  expect(tokenizeBrowserCommand('agent-browser open "https://letterpad.app/hello world"')).toEqual([
    'agent-browser',
    'open',
    'https://letterpad.app/hello world',
  ]);
  expect(() =>
    tokenizeBrowserCommand('agent-browser open https://example.com; touch /tmp/pwned'),
  ).toThrow('Use one agent-browser command per call');
});

test('pins an isolated session to the configured Hermes CDP endpoint', async () => {
  const run = vi.fn(async () => ({ stdout: 'snapshot output', stderr: '' }));
  const tool = browserTool({
    cdpPort: '45609',
    workflowId: 'workflow-a',
    runId: 'run-a',
    run,
  });
  const result = await tool.execute(
    { command: 'agent-browser snapshot' },
    new AbortController().signal,
  );
  expect(result).toBe('snapshot output');
  expect(run).toHaveBeenCalledWith(
    'agent-browser',
    ['--cdp', '45609', '--session', expect.stringMatching(/^loop-/), '--pin-tab', 'snapshot'],
    expect.objectContaining({ timeout: 45000, signal: expect.any(AbortSignal) }),
  );
});

test('rejects shell and browser session management commands', async () => {
  const run = vi.fn(async () => ({ stdout: '', stderr: '' }));
  const tool = browserTool({ cdpPort: '45609', workflowId: 'w', runId: 'r', run });
  await expect(
    tool.execute({ command: 'agent-browser close' }, new AbortController().signal),
  ).rejects.toThrow('not allowed');
  await expect(
    tool.execute({ command: 'agent-browser --cdp 1 snapshot' }, new AbortController().signal),
  ).rejects.toThrow('managed by Loop');
  expect(run).not.toHaveBeenCalled();
});
