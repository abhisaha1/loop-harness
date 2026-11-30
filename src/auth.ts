import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { MiddlewareHandler } from 'hono';

export function loadAuthToken(env: NodeJS.ProcessEnv = process.env) {
  const file = env.LOOP_AUTH_TOKEN_FILE;
  const token = file ? readFileSync(file, 'utf8').trim() : env.LOOP_AUTH_TOKEN?.trim();
  if (env.NODE_ENV === 'production' && (!token || token.length < 32))
    throw new Error('Production requires a LOOP_AUTH_TOKEN or LOOP_AUTH_TOKEN_FILE of at least 32 characters');
  return token;
}

export function authMiddleware(token: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    if (!token) return next();
    const authorization = c.req.header('authorization') ?? '';
    const cookie = c.req.header('cookie')?.split(';').map((part) => part.trim())
      .find((part) => part.startsWith('loop_session='));
    const supplied = authorization.replace(/^Bearer\s+/i, '') ||
      (cookie ? decodeURIComponent(cookie.slice('loop_session='.length)) : '');
    const expected = Buffer.from(token);
    const received = Buffer.from(supplied);
    if (expected.length !== received.length || !timingSafeEqual(expected, received))
      return c.json({ error: 'Unauthorized' }, 401);
    if (cookie && !authorization && !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      if (c.req.header('origin') !== new URL(c.req.url).origin)
        return c.json({ error: 'Same-origin request required' }, 403);
    }
    await next();
  };
}
