import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { installRuntime, listRuntimes } from './runtimes.mjs';
import { runCommand } from './commands.mjs';
import {
  initializeWorkspaceStore,
  listFiles,
  readWorkspaceFile,
  workspace,
  writeWorkspaceFile,
} from './workspace.mjs';

const port = Number(process.env.LOOP_EXECUTOR_PORT ?? 3199);
const token = (
  await readFile(process.env.LOOP_EXECUTOR_TOKEN_FILE ?? '/run/loop-executor/token', 'utf8')
).trim();
await initializeWorkspaceStore();

createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/health')
    return reply(response, 200, { status: 'ok' });
  if (!authorized(request.headers.authorization))
    return reply(response, 401, { error: 'Unauthorized' });
  if (request.method !== 'POST' || request.url !== '/execute')
    return reply(response, 404, { error: 'Not found' });
  void receive(request)
    .then(async (input) => {
      try {
        reply(response, 200, await handle(input));
      } catch (error) {
        reply(response, 400, { error: message(error) });
      }
    })
    .catch((error) => reply(response, 413, { error: message(error) }));
}).listen(port, '0.0.0.0', () => console.log('Isolated script worker is ready'));

async function handle(input) {
  if (input?.operation === 'runtimes')
    return { architecture: process.arch, names: await listRuntimes() };
  if (input?.operation === 'install_runtime') return installRuntime(input);
  const dir = await workspace(input?.workflowId);
  switch (input.operation) {
    case 'list':
      return { files: await listFiles(dir, input.path ?? '.') };
    case 'read':
      return readWorkspaceFile(dir, input.path);
    case 'write':
      return writeWorkspaceFile(dir, input.path, input.content);
    case 'run':
      return runCommand(input, dir);
    default:
      throw Error('Unknown executor operation.');
  }
}

async function receive(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 512 * 1024) throw Error('Request is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function reply(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

function authorized(header) {
  const supplied = Buffer.from(header?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(token);
  return Boolean(
    token && supplied.length === expected.length && timingSafeEqual(supplied, expected),
  );
}

function message(error) {
  return (error instanceof Error ? error.message : 'Executor request failed.').slice(0, 300);
}
