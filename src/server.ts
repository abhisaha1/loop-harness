import { serve } from '@hono/node-server';
import { app, store, history, execution, instanceSettings } from './app';
import { registerStatic } from './static';

registerStatic(app, new URL('../dist/', import.meta.url).pathname);

const server = serve({
  fetch: app.fetch,
  hostname: process.env.LOOP_HOST ?? '127.0.0.1',
  port: Number(process.env.LOOP_PORT ?? 3000),
});

function shutdown() {
  server.close(async () => {
    await execution?.runtime.close();
    store.close();
    history.close();
    instanceSettings.close();
    process.exit(0);
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
