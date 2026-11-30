import type { Hono } from 'hono';
import type { CapabilityRegistry } from '../executor/registry';

export function registerExecutorRoutes(app: Hono, registry: CapabilityRegistry) {
  app.get('/api/executor/capabilities', (c) => c.json(registry.list()));
  app.get('/api/executor/secrets', (c) => {
    const prefix = 'LOOP_EXECUTOR_SECRET_';
    const names = Object.keys(process.env)
      .filter((name) => name.startsWith(prefix) && process.env[name])
      .map((name) => name.slice(prefix.length))
      .filter((name) => /^[A-Z][A-Z0-9_]{0,63}$/.test(name))
      .sort();
    return c.json(names);
  });
}
