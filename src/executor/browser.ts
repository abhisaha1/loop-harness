import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import type { ProviderTool } from '../providers';
import { browserCommandError, describeBrowserAction } from './browser-receipt';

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
      'Run one command with the pinned agent-browser CLI. Prefer argv, e.g. ["get", "text", "@e3"], with each argument as a separate string. The legacy command string accepts an agent-browser prefix. Shell syntax and chaining are disabled.',
    parameters: {
      type: 'object',
      properties: {
        argv: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 80,
          description:
            'Arguments after agent-browser. Copy selectors literally; omit shell quoting.',
        },
        command: { type: 'string', description: 'Legacy agent-browser CLI command string.' },
      },
      oneOf: [{ required: ['argv'] }, { required: ['command'] }],
      additionalProperties: false,
    },
    onEvent: options.onEvent,
    describeCall: (input) => {
      try {
        return describeBrowserAction(browserArguments(input));
      } catch {
        return 'browser command';
      }
    },
    async execute(input, signal) {
      if (!/^[0-9]{1,5}$/.test(options.cdpPort) || Number(options.cdpPort) > 65535)
        throw Error('Set LOOP_AGENT_BROWSER_CDP to the Hermes browser tunnel port.');
      const userArgs = browserArguments(input);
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
          const result = await executeFile(file, args, settings).catch((error: unknown) => {
            throw browserCommandError(error);
          });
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

function browserArguments(input: unknown): string[] {
  const { argv, command } = (input as { argv?: unknown; command?: unknown }) ?? {};
  if (argv !== undefined) {
    if (
      command !== undefined ||
      !Array.isArray(argv) ||
      argv.length < 1 ||
      argv.length > 80 ||
      !argv.every((arg) => typeof arg === 'string' && !arg.includes('\0')) ||
      argv.join(' ').length > 2000
    )
      throw Error('Pass argv alone as 1–80 string arguments (maximum 2000 characters).');
    return argv;
  }
  if (typeof command !== 'string' || command.length > 2000 || command.includes('\0'))
    throw Error('Provide one agent-browser command (maximum 2000 characters).');
  const args = tokenizeBrowserCommand(command);
  if (args[0] === 'npx' && args[1] === 'agent-browser') args.shift();
  if (args.shift() !== 'agent-browser')
    throw Error('Use argv or prefix the command with agent-browser. Loop runs its pinned CLI.');
  return args;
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
      throw Error('Pass literal arguments in argv instead of using backslashes in command.');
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
