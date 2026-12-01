import { spawn } from 'node:child_process';
import { mkdir, chown, chmod } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { builtInCommands, runtimePath } from './runtimes.mjs';
import { safeWorkspacePath, workspaceSize } from './workspace.mjs';

const outputLimit = 8 * 1024;
const workspaceLimit = 256 * 1024 * 1024;

export async function runCommand(input, workspace) {
  if (!Array.isArray(input.argv) || !input.argv.length || input.argv.length > 80)
    throw Error('Command must be a non-empty argv array with at most 80 items.');
  const argv = input.argv.map((value) => {
    if (typeof value !== 'string' || value.length > 2048 || value.includes('\0'))
      throw Error('Command arguments must be strings shorter than 2048 characters.');
    return value;
  });
  if (!builtInCommands.has(basename(argv[0]))) {
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(argv[0]))
      throw Error('Use an installed runtime by its command name.');
    const installed = await runtimePath(argv[0]);
    if (!installed) throw Error('Runtime missing: ' + argv[0] + '. Install it in Loop Harness.');
    argv[0] = installed;
  }
  const cwd = await safeWorkspacePath(workspace.dir, input.cwd ?? '.', true, true);
  const env = await commandEnvironment(workspace);
  const redactions = addSecrets(input.secrets, env);
  const timeoutMs = Math.max(1000, Math.min(Number(input.timeoutMs) || 120000, 120000));
  const result = await spawnCommand(argv, cwd, env, workspace, timeoutMs);
  for (const secret of redactions) {
    result.stdout = result.stdout.split(secret).join('[redacted secret]');
    result.stderr = result.stderr.split(secret).join('[redacted secret]');
  }
  return result;
}

async function commandEnvironment(workspace) {
  const env = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: resolve(workspace.dir, '.home'),
    TMPDIR: resolve(workspace.dir, '.tmp'),
    npm_config_cache: resolve(workspace.dir, '.npm'),
  };
  for (const dir of [env.HOME, env.TMPDIR, env.npm_config_cache]) {
    await mkdir(dir, { recursive: true });
    await chown(dir, 0, 0);
    await chmod(dir, 0o700);
    await chown(dir, workspace.uid, workspace.gid);
  }
  return env;
}

function addSecrets(secrets, env) {
  const redactions = [];
  if (!secrets || typeof secrets !== 'object') return redactions;
  for (const [name, value] of Object.entries(secrets)) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(name) || typeof value !== 'string' || value.length > 8192)
      throw Error('Invalid selected secret.');
    env[name] = value;
    if (value) redactions.push(value);
  }
  return redactions;
}

function spawnCommand(argv, cwd, env, workspace, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(argv[0], argv.slice(1), {
      cwd,
      env,
      uid: workspace.uid,
      gid: workspace.gid,
      groups: [],
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let reason = '';
    const append = (current, value) => (current + value).slice(-outputLimit);
    const stop = (why) => {
      if (reason) return;
      reason = why;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
    };
    child.stdout.on('data', (data) => {
      outputBytes += data.length;
      stdout = append(stdout, String(data));
      if (outputBytes > 1024 * 1024) stop('output limit');
    });
    child.stderr.on('data', (data) => {
      outputBytes += data.length;
      stderr = append(stderr, String(data));
      if (outputBytes > 1024 * 1024) stop('output limit');
    });
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    const diskTimer = setInterval(async () => {
      if ((await workspaceSize(workspace.dir)) > workspaceLimit) stop('workspace size limit');
    }, 2000);
    child.on('error', (error) => {
      clearTimeout(timer);
      clearInterval(diskTimer);
      reject(
        Error(
          error.code === 'ENOENT'
            ? 'Command is not installed in the script worker.'
            : 'Unable to start command.',
        ),
      );
    });
    child.on('close', async (code) => {
      clearTimeout(timer);
      clearInterval(diskTimer);
      if (!reason && (await workspaceSize(workspace.dir)) > workspaceLimit)
        reason = 'workspace size limit';
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
      resolvePromise({
        code,
        status: reason ? 'blocked' : code === 0 ? 'success' : 'failed',
        reason,
        stdout,
        stderr,
      });
    });
  });
}
