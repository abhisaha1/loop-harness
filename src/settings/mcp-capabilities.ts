import { createHash } from 'node:crypto';
import type { CapabilityImplementation } from '../executor/registry';
import type { openCredentials } from './credentials';
import { mcpClient } from './mcp-client';
import type { McpServer, McpTool, openMcpStore } from './mcp-store';

export const mcpCredential = (id: string) => 'mcp:' + id;

function capabilityId(server: McpServer, tool: McpTool) {
  const nameHash = createHash('sha256').update(tool.name).digest('hex').slice(0, 12);
  return 'mcp-' + server.id + '-' + nameHash;
}

export function mcpCapabilities(
  store: ReturnType<typeof openMcpStore>,
  credentials: ReturnType<typeof openCredentials>,
  request = fetch,
): CapabilityImplementation[] {
  return store.list().flatMap((server) =>
    server.tools
      .filter((tool) => server.selected.includes(tool.name))
      .map((tool) => {
        const id = capabilityId(server, tool);
        const alias =
          'mcp_' +
          tool.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 26) +
          '_' +
          server.id +
          '_' +
          id.slice(-12);
        let endpointApproved = false;
        try {
          store.endpoint(server.url);
          endpointApproved = true;
        } catch {
          // A deployment can revoke access to an origin.
        }
        return {
          id,
          name: server.name + ' · ' + tool.name,
          description: tool.description || 'Call this configured MCP tool.',
          tools: [alias],
          available: server.enabled && endpointApproved,
          createTools: ({ onEvent }) => [
            {
              name: alias,
              description: tool.description || 'Call ' + tool.name + ' on ' + server.name + '.',
              parameters: tool.parameters,
              onEvent,
              describeCall: () => server.name + ' · ' + tool.name,
              async execute(input, signal) {
                const current = store.get(server.id);
                if (
                  !current?.enabled ||
                  !current.selected.includes(tool.name) ||
                  JSON.stringify(current.tools.find((item) => item.name === tool.name)) !==
                    JSON.stringify(tool)
                )
                  throw Error('This MCP tool is no longer enabled. Check Integrations.');
                const endpoint = store.endpoint(current.url);
                const token = credentials.get(mcpCredential(server.id));
                try {
                  return await mcpClient(endpoint, token, request).call(tool.name, input, signal);
                } catch {
                  throw Error(
                    signal.aborted
                      ? 'MCP tool call cancelled.'
                      : 'MCP tool call failed. Check the connection and server logs.',
                  );
                }
              },
            },
          ],
        };
      }),
  );
}
