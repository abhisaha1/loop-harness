import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { redactInput } from '../redact-input';
import { mcpToolName, type McpTool } from './mcp-store';

export function mcpClient(endpoint: URL, token?: string, request = fetch) {
  const clean = (text: string) => redactInput(token ? text.replaceAll(token, '[redacted]') : text);
  async function connect<T>(
    signal: AbortSignal,
    job: (client: Client, limit: AbortSignal) => Promise<T>,
  ) {
    const limit = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
    const client = new Client({ name: 'loop-harness', version: '1' });
    const transport = new StreamableHTTPClientTransport(endpoint, {
      requestInit: token ? { headers: { authorization: 'Bearer ' + token } } : {},
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.href !== endpoint.href) throw Error('Unexpected MCP request endpoint.');
        const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
        const response = await request(input, { ...init, signal, redirect: 'error' });
        if (response.status === 401 || response.status === 403)
          throw Error('MCP server denied access. Check its bearer token and permissions.');
        return boundedResponse(response);
      },
    });
    try {
      await client.connect(transport, { signal: limit });
      return await job(client, limit);
    } finally {
      if (transport.sessionId && !limit.aborted)
        await transport.terminateSession().catch(() => undefined);
      await client.close().catch(() => undefined);
    }
  }

  return {
    async list(signal: AbortSignal) {
      return connect(signal, async (client, limit) => {
        const tools = new Map<string, McpTool>();
        let cursor: string | undefined;
        for (let page = 0; page < 8; page++) {
          const result = await client.listTools({ cursor }, { signal: limit });
          for (const { name, description, inputSchema } of result.tools) {
            const schema = JSON.stringify(inputSchema);
            if (
              !mcpToolName.test(name) ||
              schema.length > 6000 ||
              (token && (schema.includes(token) || name.includes(token)))
            )
              continue;
            tools.set(name, {
              name,
              description: clean(description ?? '').slice(0, 800),
              parameters: inputSchema,
            });
            if (tools.size === 128) return [...tools.values()];
          }
          cursor = result.nextCursor;
          if (!cursor) return [...tools.values()];
        }
        throw Error('MCP returned too many tool catalog pages.');
      });
    },
    async call(name: string, input: unknown, signal: AbortSignal) {
      if (!input || typeof input !== 'object' || Array.isArray(input))
        throw Error('MCP tools require an argument object.');
      return connect(signal, async (client, limit) => {
        const result = await client.callTool(
          { name, arguments: input as Record<string, unknown> },
          undefined,
          { signal: limit },
        );
        if (result.isError) throw Error('MCP tool reported an error. Check the server’s logs.');
        const content =
          result.structuredContent !== undefined
            ? JSON.stringify(result.structuredContent)
            : Array.isArray(result.content)
              ? result.content
                  .flatMap((part) => (part.type === 'text' ? [part.text] : []))
                  .join('\n')
              : '';
        return clean(content || '(MCP returned no text or structured data)').slice(0, 16000);
      });
    },
  };
}

function boundedResponse(response: Response) {
  if (!response.body) return response;
  let length = 0;
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        length += chunk.byteLength;
        if (length > 256 * 1024) controller.error(Error('MCP response exceeded 256 KB.'));
        else controller.enqueue(chunk);
      },
    }),
  );
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
