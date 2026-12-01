import { readFileSync } from 'node:fs';
import { createCapabilityRegistry } from '../executor/registry';
import { browserTool } from '../executor/browser';
import { scriptTools } from '../executor/scripts';
import { createWorkerClient } from '../executor/worker-client';
import { mcpCapabilities } from './mcp-capabilities';
import type { openMcpStore } from './mcp-store';
import type { openCredentials } from './credentials';

export function configureExecutor(
  credentials: ReturnType<typeof openCredentials>,
  mcp: ReturnType<typeof openMcpStore>,
) {
  const cdpPort = process.env.LOOP_AGENT_BROWSER_CDP ?? '';
  const tokenFile = process.env.LOOP_EXECUTOR_TOKEN_FILE;
  const token = tokenFile ? readFileSync(tokenFile, 'utf8').trim() : '';
  const endpoint = process.env.LOOP_EXECUTOR_URL ?? '';
  const worker = endpoint && token ? createWorkerClient(endpoint, token) : undefined;
  const registry = createCapabilityRegistry(
    [
      {
        id: 'browser',
        name: 'Interactive browser',
        description: 'Control a separate pinned tab in the shared CDP browser.',
        tools: ['Bash'],
        available: /^[0-9]{1,5}$/.test(cdpPort) && Number(cdpPort) > 0 && Number(cdpPort) <= 65535,
        createTools: (context) => [
          browserTool({
            cdpPort,
            workflowId: context.workflowId,
            runId: context.runId,
            onEvent: context.onEvent,
          }),
        ],
      },
      {
        id: 'scripts',
        name: 'Scripts and workspace',
        description:
          'Read and write workflow files, install project packages, and run commands in a locked-down worker.',
        tools: ['workspace_list', 'workspace_read', 'workspace_write', 'run_command'],
        available: Boolean(worker),
        createTools: (context) => {
          if (!worker) throw Error('Script worker is not configured.');
          return scriptTools({
            worker,
            context,
            secretValues: credentials.scriptValues(context.secrets),
          });
        },
      },
    ],
    () => mcpCapabilities(mcp, credentials),
  );
  return { worker, registry };
}
