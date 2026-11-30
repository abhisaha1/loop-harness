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
  executable: string = kind,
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
        const child = spawn(executable, args, {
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
        child.on('close', (code) => {
          const failure =
            kind === 'opencode' ? openCodeFailure(err + '\n' + out, model) : undefined;
          const detail = kind === 'opencode' ? safeErrorDetail(err) : '';
          finish({
            status: signal.aborted
              ? 'cancelled'
              : code === 0
                ? 'success'
                : failure?.blocked
                  ? 'blocked'
                  : 'failed',
            summary: signal.aborted
              ? 'Provider request timed out or was cancelled'
              : code === 0
                ? out
                : (failure?.summary ??
                  kind.toUpperCase() +
                    ' CLI exited with code ' +
                    (code ?? 'unknown') +
                    (detail
                      ? '. Provider error: ' + detail
                      : '. No diagnostic was emitted; check model access, credentials, and provider connectivity.')),
          });
        });
        child.stdin.end(kind === 'codex' ? prompt : undefined);
      });
    },
  };
}

function safeErrorDetail(detail: string) {
  return detail
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/\b(?:sk|sess|key)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted credential]')
        .replace(/(api[_-]?key\s*[=:]\s*)\S+/gi, '$1[redacted]')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
        .trim(),
    )
    .filter(Boolean)
    .slice(-2)
    .join(' ')
    .slice(-300);
}

function openCodeFailure(detail: string, model: string) {
  const message = detail.replace(/\u001b\[[0-9;]*m/g, '').toLowerCase();
  if (
    /free usage limit|quota|rate limit|\b429\b|insufficient credit|not enough credits|billing/.test(
      message,
    )
  )
    return {
      blocked: true,
      summary: 'OpenCode usage or credit limit reached. Check model access and Console balance.',
    };
  if (
    /\b401\b|\b403\b|unauthori[sz]ed|authentication failed|invalid api key|invalid token/.test(
      message,
    )
  )
    return {
      blocked: true,
      summary:
        'OpenCode authentication or model access failed. Check OPENCODE_API_KEY and Console access.',
    };
  if (/model.*(not found|unavailable|does not exist)|unknown model|unsupported model/.test(message))
    return {
      blocked: true,
      summary: 'OpenCode model unavailable: ' + model + '. Check LOOP_OPENCODE_MODEL.',
    };
  if (/fetch failed|econn(reset|refused)|enotfound|etimedout|network error/.test(message))
    return {
      blocked: true,
      summary: 'OpenCode could not reach its inference service. Check the Pi network and retry.',
    };
  return undefined;
}
