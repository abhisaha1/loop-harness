import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getCookie } from 'hono/cookie';
import type { MiddlewareHandler } from 'hono';

const sessionAgeSeconds = 24 * 60 * 60;

function equal(left: string, right: string) {
  const expected = Buffer.from(left);
  const received = Buffer.from(right);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function loadAuthToken(env: NodeJS.ProcessEnv = process.env) {
  const file = env.LOOP_AUTH_TOKEN_FILE;
  const token = file ? readFileSync(file, 'utf8').trim() : env.LOOP_AUTH_TOKEN?.trim();
  if (env.NODE_ENV === 'production' && (!token || token.length < 32)) {
    throw new Error(
      'Production requires a LOOP_AUTH_TOKEN or LOOP_AUTH_TOKEN_FILE of at least 32 characters',
    );
  }
  return token;
}

export function matchesToken(token: string, candidate: string) {
  return equal(token, candidate);
}

export function createSession(token: string, now = Date.now()) {
  const expires = String(Math.floor(now / 1000) + sessionAgeSeconds);
  const signature = createHmac('sha256', token)
    .update('loop-session:' + expires)
    .digest('hex');
  return expires + '.' + signature;
}

export function verifySession(token: string, session: string, now = Date.now()) {
  const [expires, signature, extra] = session.split('.');
  if (extra || !/^\d{10,}$/.test(expires ?? '') || !/^[a-f0-9]{64}$/.test(signature ?? '')) {
    return false;
  }
  if (Number(expires) * 1000 <= now) return false;
  const expected = createHmac('sha256', token)
    .update('loop-session:' + expires)
    .digest('hex');
  return equal(expected, signature);
}

export function authMiddleware(token: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    if (!token) return next();

    const bearer = c.req.header('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (bearer && matchesToken(token, bearer)) return next();

    const session = getCookie(c, 'loop_session');
    if (!session || !verifySession(token, session)) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      const host = c.req.header('host');
      let sameOrigin = false;
      try {
        sameOrigin = Boolean(origin && host && new URL(origin).host === host);
      } catch {
        // Reject malformed origins.
      }
      if (!sameOrigin) {
        return c.json({ error: 'Same-origin request required' }, 403);
      }
    }

    await next();
  };
}
