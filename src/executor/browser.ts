import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import type { ProviderTool } from '../providers';

const executeFile = promisify(execFile);
const forbidden = new Set([
  'connect',
  'close',
  'quit',
  'exit',
  'install',
  'plugin',
  'config',
  'download',
  'pdf',
  'trace',
  'har',
]);
type BrowserRun = (
  file: string,
  args: string[],
  options: {
    signal: AbortSignal;
    timeout: number;
    maxBuffer: number;
    cwd: string;
    env: NodeJS.ProcessEnv;
  },
) => Promise<{ stdout: string; stderr: string }>;

export function browserTool(options: {
  cdpPort: string;
  workflowId: string;
  runId: string;
  onEvent?: (summary: string) => void;
  run?: BrowserRun;
}): ProviderTool {
  return {
    name: 'Bash',
    description:
      'Run one agent-browser command, optionally written as npx agent-browser. Loop uses its pinned CLI, not npx installation. This is not a shell: do not chain commands or use pipes, redirection, substitutions, or heredocs. Make separate calls for successive browser actions.',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string', description: 'An agent-browser CLI command.' } },
      required: ['command'],
      additionalProperties: false,
    },
    onEvent: options.onEvent,
    async execute(input, signal) {
      if (!/^[0-9]{1,5}$/.test(options.cdpPort) || Number(options.cdpPort) > 65535)
        throw Error('Set LOOP_AGENT_BROWSER_CDP to the Hermes browser tunnel port.');
      const command = (input as { command?: unknown })?.command;
      if (typeof command !== 'string' || command.length > 2000)
        throw Error('Provide one agent-browser command (maximum 2000 characters).');
      const userArgs = tokenizeBrowserCommand(command);
      if (userArgs[0] === 'npx' && userArgs[1] === 'agent-browser') userArgs.shift();
      if (userArgs.shift() !== 'agent-browser')
        throw Error(
          'Use agent-browser <command> or npx agent-browser <command>. Loop runs its pinned CLI without installing packages.',
        );
      if (!userArgs.length || forbidden.has(userArgs[0]))
        throw Error('That agent-browser command is not allowed in a shared browser session.');
      if (
        userArgs.some((arg) =>
          /^--?(?:cdp(?:-|$|=)|(?:session|profile|provider|extension|auto-connect)(?:$|=))/i.test(
            arg,
          ),
        ) ||
        userArgs.includes('-p')
      )
        throw Error('Browser endpoint, session, and provider flags are managed by Loop.');
      if (userArgs.some((arg) => /^--?(?:output|path|file)(?:$|=)/i.test(arg)))
        throw Error('Browser file output is disabled in this capability.');
      const session =
        'loop-' +
        createHash('sha256')
          .update(options.workflowId + ':' + options.runId)
          .digest('hex')
          .slice(0, 20);
      const args = ['--cdp', options.cdpPort, '--session', session, '--pin-tab', ...userArgs];
      const run: BrowserRun =
        options.run ??
        (async (file, args, settings) => {
          const result = await executeFile(file, args, settings);
          return { stdout: String(result.stdout), stderr: String(result.stderr) };
        });
      const result = await run('agent-browser', args, {
        signal,
        timeout: 45000,
        maxBuffer: 128 * 1024,
        cwd: '/tmp',
        env: {
          PATH: '/usr/local/bin:/usr/bin:/bin',
          HOME: '/tmp',
          AGENT_BROWSER_AUTO_CONNECT: '0',
        },
      });
      const output = (result.stdout + result.stderr).trim();
      return output.slice(0, 8000) || 'Command completed with no output.';
    },
  };
}

export function tokenizeBrowserCommand(command: string): string[] {
  const args: string[] = [];
  let word = '';
  let quote = '';
  for (const char of command.trim()) {
    if (!quote && /[;&|<>`$\n\r]/.test(char))
      throw Error(
        'Use one agent-browser command per call. Shell operators, pipes, redirection, and chaining are not supported.',
      );
    if (char === '\\')
      throw Error('Escaped shell characters are not supported; pass plain command arguments.');
    if (quote) {
      if (char === quote) quote = '';
      else word += char;
    } else if (char === '"' || char === "'") quote = char;
    else if (/\s/.test(char)) {
      if (word) {
        args.push(word);
        word = '';
      }
    } else word += char;
  }
  if (quote) throw Error('Unclosed quote in browser command.');
  if (word) args.push(word);
  return args;
}
