import type { ProviderTool } from '../providers';
import type { CapabilityContext } from './registry';
import type { createWorkerClient } from './worker-client';

type Worker = ReturnType<typeof createWorkerClient>;

export function scriptTools(options: {
  worker: Worker;
  context: CapabilityContext;
  secretValues: Record<string, string>;
}): ProviderTool[] {
  const { worker, context } = options;
  const common = { workflowId: context.workflowId };
  const onEvent = context.onEvent;
  return [
    tool(
      'workspace_list',
      'List files in this workflow’s private script workspace.',
      {
        type: 'object',
        properties: { path: { type: 'string' } },
        additionalProperties: false,
      },
      async (input, signal) => {
        const result = await worker.execute(
          { ...common, operation: 'list', path: text(input.path, '.') },
          signal,
        );
        return format(result);
      },
      onEvent,
    ),
    tool(
      'workspace_read',
      'Read a UTF-8 file from this workflow’s private script workspace.',
      {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
        additionalProperties: false,
      },
      async (input, signal) => {
        const result = await worker.execute(
          { ...common, operation: 'read', path: text(input.path) },
          signal,
        );
        return format(result);
      },
      onEvent,
    ),
    tool(
      'workspace_write',
      'Create or replace a file in this workflow’s private script workspace.',
      {
        type: 'object',
        properties: { path: { type: 'string' }, content: { type: 'string' } },
        required: ['path', 'content'],
        additionalProperties: false,
      },
      async (input, signal) => {
        const result = await worker.execute(
          { ...common, operation: 'write', path: text(input.path), content: text(input.content) },
          signal,
        );
        return format(result);
      },
      onEvent,
    ),
    tool(
      'run_command',
      'Run an argv command in the private script workspace. Use npm, node, python3, pip3, git, curl, wget, bash, sh, or a runtime installed in the Loop Harness UI. Invoke installed runtimes directly by command name. Commands have no Loop credentials unless a secret is explicitly selected for this step.',
      {
        type: 'object',
        properties: {
          argv: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 80 },
          cwd: { type: 'string' },
          timeoutMs: { type: 'integer', minimum: 1000, maximum: 120000 },
        },
        required: ['argv'],
        additionalProperties: false,
      },
      async (input, signal) => {
        const secretValues = Object.fromEntries(
          context.secrets
            .filter((name) => options.secretValues[name])
            .map((name) => [name, options.secretValues[name]]),
        );
        const result = await worker.execute(
          {
            ...common,
            operation: 'run',
            argv: strings(input.argv),
            cwd: text(input.cwd, '.'),
            timeoutMs: number(input.timeoutMs, 120000),
            secrets: secretValues,
          },
          signal,
        );
        return format(result);
      },
      onEvent,
      true,
    ),
  ];
}

function tool(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
  execute: (input: Record<string, unknown>, signal: AbortSignal) => Promise<string>,
  onEvent?: (summary: string) => void,
  eventResult = false,
): ProviderTool {
  return {
    name,
    description,
    parameters,
    eventResult,
    onEvent: (summary, result) =>
      onEvent?.(summary + (eventResult && result ? ' ' + result.slice(0, 650) : '')),
    async execute(input, signal) {
      if (!input || typeof input !== 'object' || Array.isArray(input))
        throw Error('Tool input must be an object.');
      return execute(input as Record<string, unknown>, signal);
    },
  };
}

function format(value: unknown): string {
  return JSON.stringify(value).slice(0, 8000);
}

function text(value: unknown, fallback?: string): string {
  if (typeof value !== 'string') {
    if (fallback !== undefined) return fallback;
    throw Error('Expected a string value.');
  }
  return value;
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
    throw Error('Command argv must be a string array.');
  return value as string[];
}

function number(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
