import type { Hono } from 'hono';
import { z, ZodError } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { openInstanceSettings } from '../settings/instance';
import { scriptCredentialName } from '../settings/credentials';

const secretInput = z
  .object({
    value: z
      .string()
      .min(1)
      .max(4096)
      .refine((value) => !/[\x00-\x1f\x7f]/.test(value)),
  })
  .strict();
const execute = promisify(execFile);

export function registerConnectionRoutes(
  app: Hono,
  settings: ReturnType<typeof openInstanceSettings>,
) {
  const { connections, credentials, providers, legacy } = settings;
  app.get('/api/settings/providers', (c) =>
    c.json({
      connections: providers.list(),
      roles: {
        planner: connections.assigned('planner') ?? '',
        execution: connections.assigned('execution') ?? '',
        judge: connections.assigned('judge') ?? '',
        summarizer: connections.assigned('summarizer') ?? '',
        handoffMapper: connections.assigned('handoffMapper') ?? '',
      },
    }),
  );
  app.put('/api/settings/providers/roles', async (c) => {
    try {
      connections.saveRoles(await c.req.json());
      return c.json({ saved: true });
    } catch (error) {
      return c.json({ error: message(error) }, 400);
    }
  });
  app.get('/api/settings/providers/codex/status', async (c) => {
    try {
      await execute('codex', ['login', 'status'], { timeout: 5000, maxBuffer: 4096 });
      return c.json({ status: 'Authenticated' });
    } catch (error) {
      const unavailable = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return c.json({ status: unavailable ? 'CLI unavailable' : 'Authentication unavailable' });
    }
  });
  app.put('/api/settings/providers/:id', async (c) => {
    const id = c.req.param('id');
    try {
      const input: unknown = await c.req.json();
      if (id === 'opencode') {
        legacy.setModel(z.object({ model: z.string() }).strict().parse(input).model);
      } else {
        connections.save(id, input, () => providers.source(id) === 'settings');
      }
      return c.json({ saved: true });
    } catch (error) {
      return c.json({ error: message(error) }, 400);
    }
  });
  app.get('/api/settings/providers/:id/models', async (c) => {
    try {
      const models = await providers.open(c.req.param('id')).models();
      return c.json({ models: models.slice(0, 1000) });
    } catch {
      return c.json(
        { error: 'Model discovery failed. Check the connection or use a manual model ID.' },
        502,
      );
    }
  });
  app.get('/api/settings/credentials', (c) =>
    c.json({
      writable: credentials.writable,
      scripts: credentials.scripts(),
      providers: providers.list().map(({ id, name, credentialSource, requiresKey }) => ({
        id,
        name,
        credentialSource,
        requiresKey,
      })),
    }),
  );
  app.on(['PUT', 'DELETE'], '/api/settings/credentials/:kind/:name', async (c) => {
    const { kind, name } = c.req.param();
    let id: string;
    if (kind === 'provider' && providers.configured(name)) {
      if (providers.source(name) === 'environment')
        return c.json({ error: 'Change this key in the deployment environment.' }, 409);
      id = providers.keyId(name);
    } else if (kind === 'script' && scriptCredentialName.test(name)) {
      if (credentials.scripts().some((item) => item.name === name && item.source === 'environment'))
        return c.json({ error: 'Change this credential in the deployment environment.' }, 409);
      id = 'script:' + name;
    } else {
      return c.notFound();
    }
    try {
      if (c.req.method === 'DELETE') credentials.remove(id);
      else credentials.save(id, secretInput.parse(await c.req.json()).value);
      return c.json({ saved: true });
    } catch (error) {
      return c.json({ error: message(error) }, 400);
    }
  });
}

function message(error: unknown) {
  return error instanceof ZodError || error instanceof SyntaxError
    ? 'Check the settings fields and try again.'
    : error instanceof Error
      ? error.message
      : 'Settings could not be saved.';
}
