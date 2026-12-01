import type { Hono } from 'hono';
import type { CapabilityRegistry } from '../executor/registry';

import type { createWorkerClient, WorkerRequest } from '../executor/worker-client';

export function registerExecutorRoutes(
  app: Hono,
  registry: CapabilityRegistry,
  worker?: ReturnType<typeof createWorkerClient>,
  secretNames?: () => string[],
) {
  app.get('/api/executor/runtimes', async (c) => {
    if (!worker) return c.json({ error: 'Script executor is unavailable.' }, 503);
    try {
      return c.json(await worker.execute({ operation: 'runtimes' }, c.req.raw.signal));
    } catch (error) {
      return c.json({ error: String(error instanceof Error ? error.message : error) }, 502);
    }
  });
  app.post('/api/executor/runtimes', async (c) => {
    if (!worker) return c.json({ error: 'Script executor is unavailable.' }, 503);
    const input = await c.req.json().catch(() => undefined);
    if (
      typeof input?.name !== 'string' ||
      input.name.length > 40 ||
      typeof input.source !== 'string' ||
      input.source.length > 1000 ||
      typeof input.sha256 !== 'string' ||
      input.sha256.length !== 64
    )
      return c.json({ error: 'Enter the command name, release asset URL and SHA-256.' }, 400);
    const request: WorkerRequest = {
      operation: 'install_runtime',
      name: input.name,
      source: input.source,
      sha256: input.sha256,
    };
    try {
      return c.json(await worker.execute(request, c.req.raw.signal), 201);
    } catch (error) {
      return c.json({ error: String(error instanceof Error ? error.message : error) }, 400);
    }
  });
  app.get('/api/executor/capabilities', (c) => c.json(registry.list()));
  app.get('/api/executor/secrets', (c) => {
    if (secretNames) return c.json(secretNames());
    const prefix = 'LOOP_EXECUTOR_SECRET_';
    const names = Object.keys(process.env)
      .filter((name) => name.startsWith(prefix) && process.env[name])
      .map((name) => name.slice(prefix.length))
      .filter((name) => /^[A-Z][A-Z0-9_]{0,63}$/.test(name))
      .sort();
    return c.json(names);
  });
}
