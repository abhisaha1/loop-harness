import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { Hono } from 'hono';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

export function registerStatic(app: Hono, directory: string) {
  const root = resolve(directory);
  app.get('*', (c) => {
    let requested: string;
    try {
      requested = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.notFound();
    }
    if (requested.startsWith('/api/')) return c.notFound();
    const relative = requested === '/' ? 'index.html' : requested.slice(1);
    const file = resolve(join(root, relative));
    if (file !== root && !file.startsWith(root + sep)) return c.notFound();
    try {
      const actual = statSync(file).isFile() ? file : join(root, 'index.html');
      const body = readFileSync(actual);
      return c.body(body, 200, {
        'content-type': types[extname(actual)] ?? 'application/octet-stream',
      });
    } catch {
      return c.notFound();
    }
  });
}
