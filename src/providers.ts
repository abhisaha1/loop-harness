import { spawn } from 'node:child_process';
export type ProviderResult = {
  status: 'success' | 'failed' | 'cancelled' | 'blocked';
  summary: string;
};
export interface Provider {
  run(prompt: string, signal: AbortSignal): Promise<ProviderResult>;
}
export const mockProvider: Provider = {
  async run(prompt, signal) {
    return signal.aborted
      ? { status: 'cancelled', summary: '' }
      : { status: 'success', summary: prompt.slice(0, 4000) };
  },
};
export function cliProvider(
  kind: 'codex' | 'opencode',
  enabled = false,
  model = 'opencode/big-pickle',
): Provider {
  return {
    async run(prompt, signal) {
      if (!enabled)
        return {
          status: 'blocked',
          summary: 'Provider requires explicit subscription/free-model configuration',
        };
      if (signal.aborted) return { status: 'cancelled', summary: '' };
      return new Promise((resolve) => {
        const args =
          kind === 'codex'
            ? ['exec', '--sandbox', 'read-only', '-']
            : ['run', '--agent', 'loop', '--model', model, prompt];
        const child = spawn(kind, args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          signal,
          env: process.env,
          cwd: kind === 'opencode' ? '/tmp' : undefined,
        });
        let out = '',
          err = '',
          done = false;
        const finish = (r: ProviderResult) => {
          if (!done) {
            done = true;
            resolve(r);
          }
        };
        child.stdout.on('data', (d) => {
          out = (out + String(d)).slice(-4000);
        });
        child.stderr.on('data', (d) => {
          err = (err + String(d)).slice(-4000);
        });
        child.stdin.on('error', () => {});
        child.on('error', () =>
          finish({
            status: signal.aborted ? 'cancelled' : 'blocked',
            summary: 'Provider unavailable or interrupted',
          }),
        );
        child.on('close', (code) =>
          finish({
            status: signal.aborted
              ? 'cancelled'
              : code === 0
                ? 'success'
                : /quota|rate limit|429|auth/i.test(err)
                  ? 'blocked'
                  : 'failed',
            summary: code === 0 ? out : 'Provider execution did not succeed',
          }),
        );
        child.stdin.end(kind === 'codex' ? prompt : undefined);
      });
    },
  };
}
