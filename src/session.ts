import type { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createSession, matchesToken, verifySession } from './auth';

const form = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Loop Harness — Sign in</title>
  <style>
    body { font: 16px system-ui, sans-serif; background: #101318; color: #f5f5f5;
      min-height: 100vh; display: grid; place-items: center; margin: 0; }
    main { padding: 2rem; width: min(100% - 3rem, 24rem); }
    input, button { box-sizing: border-box; display: block; width: 100%;
      padding: .8rem; margin-top: .8rem; font: inherit; border-radius: .5rem; }
    input { background: #222733; color: white; border: 1px solid #596170; }
    button { background: #dde4ef; color: #101318; cursor: pointer; border: 0; }
  </style>
</head>
<body><main><h1>Loop Harness</h1><p>Enter your local access token.</p>
<form action="/login" method="post">
<label for="token">Access token</label>
<input id="token" name="token" type="password" required autofocus autocomplete="off">
<button type="submit">Sign in</button>
</form></main></body></html>`;

export function registerSessionRoutes(app: Hono, token: string | undefined) {
  if (!token) return;
  app.get('/login', (c) => {
    if (verifySession(token, getCookie(c, 'loop_session') ?? '')) return c.redirect('/');
    return c.html(form);
  });
  app.post('/login', async (c) => {
    const body = await c.req.parseBody();
    if (!matchesToken(token, String(body.token ?? ''))) {
      return c.text('Invalid access token', 401);
    }
    setCookie(c, 'loop_session', createSession(token), {
      httpOnly: true,
      sameSite: 'Strict',
      secure: new URL(c.req.url).protocol === 'https:',
      path: '/',
      maxAge: 24 * 60 * 60,
    });
    return c.redirect('/');
  });
  app.post('/logout', (c) => {
    deleteCookie(c, 'loop_session', { path: '/' });
    return c.redirect('/login');
  });
}
