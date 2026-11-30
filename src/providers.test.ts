import { test, expect } from 'vitest';
import { mockProvider, cliProvider } from './providers';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
test('mock and disabled providers', async () => {
  const c = new AbortController();
  expect((await mockProvider.run('hello', c.signal)).summary).toBe('hello');
  expect((await cliProvider('codex').run('hello', c.signal)).status).toBe('blocked');
  c.abort();
  expect((await mockProvider.run('hello', c.signal)).status).toBe('cancelled');
});

test('OpenCode reports a useful sanitized CLI failure without contacting a provider', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'loop-provider-'));
  const executable = join(directory, 'fake-opencode');
  writeFileSync(
    executable,
    "#!/bin/sh\nprintf '%s\\n' 'Request failed: insufficient credits for api_key=sk-test-secret' >&2\nexit 1\n",
  );
  chmodSync(executable, 0o755);
  try {
    const result = await cliProvider('opencode', true, 'test/model', executable).run(
      'test prompt',
      new AbortController().signal,
    );
    expect(result.status).toBe('blocked');
    expect(result.summary).toContain('credit limit');
    expect(result.summary).not.toContain('sk-test-secret');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('OpenCode includes sanitized stderr when an unfamiliar CLI error occurs', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'loop-provider-'));
  const executable = join(directory, 'fake-opencode');
  writeFileSync(executable, "#!/bin/sh\necho 'Provider execution did not succeed' >&2\nexit 1\n");
  chmodSync(executable, 0o755);
  try {
    const result = await cliProvider('opencode', true, 'test/model', executable).run(
      'test prompt',
      new AbortController().signal,
    );
    expect(result.summary).toContain('Provider execution did not succeed');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
