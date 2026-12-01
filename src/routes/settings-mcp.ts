import type { Hono } from 'hono';
import { z } from 'zod';
import type { openInstanceSettings } from '../settings/instance';
import { mcpClient } from '../settings/mcp-client';
import { mcpCredential } from '../settings/mcp-capabilities';
import { mcpToolName, type McpServer } from '../settings/mcp-store';

const bearer = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[\x21-\x7e]+$/);
const createConnection = z
  .object({
    name: z.string().trim().min(1).max(80),
    url: z.string().trim().min(1).max(512),
    token: bearer.optional(),
  })
  .strict();
const selection = z
  .object({
    revision: z.number().int().nonnegative(),
    enabled: z.boolean(),
    selected: z.array(z.string().regex(mcpToolName)).max(32),
  })
  .strict();

export function registerMcpSettings(app: Hono, settings: ReturnType<typeof openInstanceSettings>) {
  const { credentials, mcp } = settings;
  const path = '/api/settings/mcp';
  const describe = ({ tools, ...server }: McpServer) => ({
    ...server,
    tools: tools.map(({ name, description }) => ({ name, description })),
    hasToken: credentials.has(mcpCredential(server.id)),
  });

  app.get(path, (c) =>
    c.json({
      connections: mcp.list().map(describe),
      origins: mcp.origins,
      credentialStorage: credentials.writable,
    }),
  );
  app.post(path, async (c) => {
    const input = createConnection.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: 'Provide a name and a valid MCP endpoint.' }, 400);
    const { name, url, token } = input.data;
    if (token && !credentials.writable)
      return c.json(
        { error: 'Configure Settings credential encryption before saving a bearer token.' },
        400,
      );
    try {
      const server = mcp.add(name, url);
      if (token) {
        try {
          credentials.save(mcpCredential(server.id), token);
        } catch {
          mcp.remove(server.id);
          return c.json({ error: 'Could not save the MCP credential.' }, 500);
        }
      }
      return c.json(describe(server), 201);
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Could not add MCP connection.' },
        400,
      );
    }
  });
  app.post(path + '/:id/discover', async (c) => {
    const server = mcp.get(c.req.param('id') ?? '');
    if (!server) return c.notFound();
    let discovered;
    try {
      const token = credentials.get(mcpCredential(server.id));
      discovered = await mcpClient(mcp.endpoint(server.url), token).list(c.req.raw.signal);
    } catch {
      return c.json(
        {
          error:
            'Could not discover MCP tools. Check the endpoint, its connection permissions, and credentials.',
        },
        502,
      );
    }
    try {
      return c.json(describe(mcp.discover(server.id, server.revision, discovered)));
    } catch {
      return c.json({ error: 'This connection changed during discovery. Reload and retry.' }, 409);
    }
  });
  app.put(path + '/:id', async (c) => {
    const id = c.req.param('id') ?? '';
    if (!mcp.get(id)) return c.notFound();
    const parsed = selection.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success)
      return c.json({ error: 'Choose tool names from this server’s catalog.' }, 400);
    try {
      const { revision, enabled, selected } = parsed.data;
      return c.json(describe(mcp.select(id, revision, enabled, selected)));
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Could not save MCP tools.' },
        409,
      );
    }
  });
  app.put(path + '/:id/token', async (c) => {
    const server = mcp.get(c.req.param('id') ?? '');
    if (!server) return c.notFound();
    const parsed = bearer.nullable().safeParse((await c.req.json().catch(() => undefined))?.token);
    if (!parsed.success)
      return c.json({ error: 'Provide a bearer token or remove the saved token.' }, 400);
    try {
      if (parsed.data) credentials.save(mcpCredential(server.id), parsed.data);
      else credentials.remove(mcpCredential(server.id));
      return c.json(describe(server));
    } catch {
      return c.json(
        { error: 'Could not save the MCP credential. Check Settings credential encryption.' },
        400,
      );
    }
  });
}
