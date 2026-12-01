import type { PromptSnapshot } from './settings/prompts';
import { spawn } from 'node:child_process';

export type ProviderResult = {
  status: 'success' | 'failed' | 'cancelled' | 'blocked';
  summary: string;
  oversizedOutput?: string;
};
export type ProviderTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute(input: unknown, signal: AbortSignal): Promise<string>;
  onEvent?: (summary: string, result?: string) => void;
  eventResult?: boolean;
  describeCall?: (input: unknown) => string;
};
export interface Provider {
  run(
    prompt: string,
    signal: AbortSignal,
    tools?: ProviderTool[],
    options?: {
      maxToolCalls?: number;
      maxToolOutputChars?: number;
      maxOutputChars?: number;
      prompts?: PromptSnapshot;
    },
  ): Promise<ProviderResult>;
}

export function resolveAgentProvider(configured: string) {
  return configured === 'codex' || configured === 'opencode' ? configured : 'mock';
}

export const mockProvider: Provider = {
  async run(prompt, signal) {
    return signal.aborted
      ? { status: 'cancelled', summary: '' }
      : { status: 'success', summary: prompt.slice(0, 4000) };
  },
};

export function cliProvider(enabled = false): Provider {
  return {
    async run(prompt, signal) {
      if (!enabled) return { status: 'blocked', summary: 'Codex provider is not configured.' };
      if (signal.aborted) return { status: 'cancelled', summary: '' };
      return new Promise((resolve) => {
        const child = spawn('codex', ['exec', '--sandbox', 'read-only', '-'], {
          stdio: ['pipe', 'pipe', 'pipe'],
          signal,
        });
        let output = '';
        let errorOutput = '';
        let done = false;
        const finish = (result: ProviderResult) => {
          if (done) return;
          done = true;
          resolve(result);
        };
        child.stdout.on('data', (data) => {
          output = (output + String(data)).slice(-4000);
        });
        child.stderr.on('data', (data) => {
          errorOutput = (errorOutput + String(data)).slice(-300);
        });
        child.stdin.on('error', () => {});
        child.on('error', () =>
          finish({ status: 'blocked', summary: 'Codex CLI is unavailable or interrupted.' }),
        );
        child.on('close', (code) =>
          finish(
            signal.aborted
              ? { status: 'cancelled', summary: 'Codex request was cancelled or timed out.' }
              : code === 0
                ? { status: 'success', summary: output }
                : {
                    status: 'failed',
                    summary:
                      'Codex CLI exited with code ' +
                      (code ?? 'unknown') +
                      (errorOutput
                        ? ': ' + errorOutput.trim()
                        : '. Check Codex authentication and logs.'),
                  },
          ),
        );
        child.stdin.end(prompt);
      });
    },
  };
}
