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

test('accepts the skill-approved npx form but invokes only Loop’s pinned CLI', async () => {
  const run = vi.fn(async () => ({ stdout: 'skill guide', stderr: '' }));
  const tool = browserTool({ cdpPort: '45609', workflowId: 'w', runId: 'r', run });
  const result = await tool.execute(
    { command: 'npx agent-browser skills get core' },
    new AbortController().signal,
  );
  expect(result).toBe('skill guide');
  expect(run).toHaveBeenCalledWith(
    'agent-browser',
    expect.arrayContaining(['skills', 'get', 'core']),
    expect.objectContaining({ cwd: '/tmp' }),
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
  await expect(
    tool.execute({ command: 'npx other-package' }, new AbortController().signal),
  ).rejects.toThrow('runs its pinned CLI');
  expect(run).not.toHaveBeenCalled();
});

test('forwards a CSS selector with a literal backslash as a single argv argument', async () => {
  const run = vi.fn(async () => ({ stdout: 'article text', stderr: '' }));
  const tool = browserTool({ cdpPort: '45609', workflowId: 'w', runId: 'r', run });
  const selector = String.raw`#source\:article`;
  await expect(
    tool.execute({ argv: ['get', 'text', selector] }, new AbortController().signal),
  ).resolves.toBe('article text');
  expect(run.mock.calls).toHaveLength(1);
  expect(run).toHaveBeenCalledWith(
    'agent-browser',
    ['--cdp', '45609', '--session', expect.any(String), '--pin-tab', 'get', 'text', selector],
    expect.objectContaining({ cwd: '/tmp' }),
  );
  await expect(
    tool.execute({ argv: ['snapshot', '--cdp=1'] }, new AbortController().signal),
  ).rejects.toThrow('managed by Loop');
});
