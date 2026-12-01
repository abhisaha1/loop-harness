import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { workflow } from '../packages/shared/index';
import { start, step } from './engine';
import { openCodeProvider } from './opencode-provider';
import { registerSettingsRoutes } from './routes/settings';
import { configureExecutor } from './settings/executor';
import { openInstanceSettings } from './settings/instance';

test('discovers and invokes only approved MCP tools in an OpenCode workflow step', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'loop-mcp-'));
  const token = 'sample-private-bearer-token';
  const calls = vi.fn();
  const host = new Hono();
  const sessions = new Map<
    string,
    { server: McpServer; transport: WebStandardStreamableHTTPServerTransport }
  >();
  host.all('/mcp', async (c) => {
    if (c.req.header('authorization') !== 'Bearer ' + token) return c.text('Unauthorized', 401);
    const id = c.req.header('mcp-session-id');
    if (id) {
      const session = sessions.get(id);
      if (!session) return c.notFound();
      return session.transport.handleRequest(c.req.raw);
    }
    const server = new McpServer({ name: 'document-fixture', version: '1' });
    server.registerTool(
      'find_document',
      { description: 'Find a document', inputSchema: { query: z.string() } },
      ({ query }) => {
        calls(query);
        return { content: [{ type: 'text', text: 'Document: ' + query }] };
      },
    );
    server.registerTool('other_tool', {}, () => ({ content: [{ type: 'text', text: 'Other' }] }));
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      enableJsonResponse: true,
      onsessioninitialized: (sessionId) => {
        sessions.set(sessionId, { server, transport });
      },
    });
    await server.connect(transport);
    return transport.handleRequest(c.req.raw);
  });
  const listener = serve({ fetch: host.fetch, hostname: '127.0.0.1', port: 0 });
  await new Promise<void>((ready) => listener.once('listening', ready));
  const address = listener.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const origin = 'http://127.0.0.1:' + address.port;
  const settings = openInstanceSettings(join(temp, 'db.sqlite'), {
    LOOP_MCP_ALLOWED_ORIGINS: origin,
    LOOP_SETTINGS_KEY: randomBytes(32).toString('hex'),
  });
  const app = new Hono();
  registerSettingsRoutes(app, settings, true);
  const api = (suffix: string, method: string, body?: unknown) =>
    app.request('/api/settings/mcp' + suffix, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    expect(
      (await api('', 'POST', { name: 'Unapproved', url: 'http://127.0.0.1:1/mcp' })).status,
    ).toBe(400);
    const { registry } = configureExecutor(settings.credentials, settings.mcp);
    const added = await api('', 'POST', { name: 'Documents', url: origin + '/mcp', token });
    expect(added.status).toBe(201);
    const connection = await added.json();
    expect(connection).toMatchObject({ enabled: false, tools: [], hasToken: true });
    expect(JSON.stringify(await (await api('', 'GET')).json())).not.toContain(token);
    const suffix = '/' + connection.id;
    const discovered = await api(suffix + '/discover', 'POST');
    expect(discovered.status).toBe(200);
    const catalog = await discovered.json();
    expect(catalog.tools.map(({ name }: { name: string }) => name)).toEqual([
      'find_document',
      'other_tool',
    ]);
    expect(registry.list().some(({ id }) => id.startsWith('mcp-'))).toBe(false);
    const approved = await api(suffix, 'PUT', {
      revision: catalog.revision,
      enabled: true,
      selected: ['find_document'],
    });
    expect(approved.status).toBe(200);
    const selected = await approved.json();
    const [capability] = registry.list().filter(({ id }) => id.startsWith('mcp-'));
    const [alias] = capability.tools;
    const graph = workflow.parse({
      id: 'mcp-workflow',
      goal: 'Find documents',
      status: 'active',
      schedule: { type: 'manual' },
      metric: { name: 'quality', direction: 'maximize' },
      entry: 'search',
      nodes: [
        {
          id: 'search',
          type: 'agent',
          provider: 'opencode',
          instructions: 'Find the notes.',
          capabilities: [capability.id],
        },
      ],
      edges: [],
    });
    const onEvent = vi.fn();
    const tools = registry.createTools([capability.id], {
      workflowId: graph.id,
      runId: 'run',
      secrets: [],
      onEvent,
    });
    const provider = openCodeProvider({
      apiKey: 'fixture',
      model: 'mock-model',
      request: vi
        .fn<typeof fetch>()
        .mockImplementationOnce(async (_url, init) => {
          expect(
            JSON.parse(String(init?.body)).tools.map(
              ({ function: call }: { function: { name: string } }) => call.name,
            ),
          ).toEqual([alias]);
          return Response.json({
            choices: [
              {
                message: {
                  tool_calls: [
                    {
                      id: 'tool-1',
                      type: 'function',
                      function: { name: alias, arguments: '{"query":"release notes"}' },
                    },
                  ],
                },
              },
            ],
          });
        })
        .mockImplementationOnce(async (_url, init) => {
          const messages = JSON.parse(String(init?.body)).messages;
          expect(messages.at(-1).content).toBe('Document: release notes');
          return Response.json({ choices: [{ message: { content: 'Found the release notes.' } }] });
        }),
    });
    const result = await step(graph, 'v1', start(graph, 'v1'), {
      now: 0,
      signal: AbortSignal.timeout(10000),
      providers: { opencode: provider },
      toolsForAgent: () => tools,
    });
    expect(result.state).toBe('succeeded');
    expect(calls).toHaveBeenCalledExactlyOnceWith('release notes');
    expect(onEvent.mock.calls[0][0]).toContain('Documents · find_document completed');
    await api(suffix, 'PUT', {
      revision: selected.revision,
      enabled: false,
      selected: ['find_document'],
    });
    expect(() => registry.validate([capability.id])).toThrow('not configured');
    await expect(
      tools[0].execute({ query: 'second attempt' }, AbortSignal.timeout(1000)),
    ).rejects.toThrow('no longer enabled');
    expect(calls).toHaveBeenCalledOnce();
  } finally {
    await Promise.all([...sessions.values()].map(({ server }) => server.close()));
    await new Promise<void>((done) => listener.close(() => done()));
    settings.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
