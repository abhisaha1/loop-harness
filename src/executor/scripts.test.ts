import { expect, test, vi } from 'vitest';
import { scriptTools } from './scripts';
import type { WorkerRequest, createWorkerClient } from './worker-client';

const signal = new AbortController().signal;

test('exposes only selected secrets to the isolated script command', async () => {
  const execute = vi.fn(async (_input: WorkerRequest, _signal: AbortSignal) => ({
    operation: _input.operation,
    cancelled: _signal.aborted,
    status: 'success',
    stdout: '[redacted secret]',
  }));
  const worker = { execute } as unknown as ReturnType<typeof createWorkerClient>;
  const tools = scriptTools({
    worker,
    context: { workflowId: 'workflow-a', runId: 'run-a', secrets: ['LETTERPAD_KEY'] },
    secretValues: { LETTERPAD_KEY: 'private-value', OTHER_KEY: 'not-selected' },
  });
  const command = tools.find((tool) => tool.name === 'run_command');
  expect(command).toBeDefined();
  const result = await command!.execute({ argv: ['node', 'publish.js'] }, signal);
  expect(result).toContain('[redacted secret]');
  expect(execute).toHaveBeenCalledWith(
    {
      workflowId: 'workflow-a',
      operation: 'run',
      argv: ['node', 'publish.js'],
      cwd: '.',
      timeoutMs: 120000,
      secrets: { LETTERPAD_KEY: 'private-value' },
    },
    signal,
  );
});

test('does not pass any secret when the workflow step grants none', async () => {
  const execute = vi.fn(async (_input: WorkerRequest, _signal: AbortSignal) => ({
    operation: _input.operation,
    cancelled: _signal.aborted,
    status: 'success',
  }));
  const worker = { execute } as unknown as ReturnType<typeof createWorkerClient>;
  const tools = scriptTools({
    worker,
    context: { workflowId: 'workflow-a', runId: 'run-a', secrets: [] },
    secretValues: { LETTERPAD_KEY: 'private-value' },
  });
  const command = tools.find((tool) => tool.name === 'run_command');
  await command!.execute({ argv: ['node', 'check.js'] }, signal);
  expect(execute.mock.calls[0][0]).toMatchObject({ secrets: {} });
});
