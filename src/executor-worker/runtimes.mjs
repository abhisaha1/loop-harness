import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const builtInCommands = new Set([
  'node',
  'npm',
  'npx',
  'python3',
  'pip3',
  'bash',
  'sh',
  'git',
  'curl',
  'wget',
]);

const directory = '/state/runtimes';
const maxBytes = 64 * 1024 * 1024;
const namePattern = /^[a-z][a-z0-9_-]{0,39}$/;
let installing = false;

export async function listRuntimes() {
  await mkdir(directory, { recursive: true, mode: 0o755 });
  return (await readdir(directory)).filter((name) => namePattern.test(name)).sort();
}

export async function runtimePath(name) {
  if (!namePattern.test(name) || !(await listRuntimes()).includes(name)) return;
  return join(directory, name);
}

export async function installRuntime({ name, source, sha256 }) {
  if (!namePattern.test(name ?? '') || !/^[a-f0-9]{64}$/i.test(sha256 ?? ''))
    throw Error('Enter a command name and a SHA-256 checksum.');
  if (builtInCommands.has(name)) throw Error('This command is already provided by the executor.');
  const url = URL.parse(source ?? '');
  if (
    !url ||
    url.origin !== 'https://github.com' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/[\w.-]+\/[\w.-]+\/releases\/download\/[^/]+\/[^/]+$/.test(url.pathname)
  )
    throw Error('Enter a direct GitHub release asset URL.');
  if (installing) throw Error('Another runtime is being installed.');
  installing = true;
  const temporary = join(directory, '.' + randomUUID());
  try {
    const installed = await listRuntimes();
    if (installed.includes(name)) throw Error('This command name is already installed.');
    if (installed.length >= 8) throw Error('The executor can store up to eight runtimes.');
    const signal = AbortSignal.timeout(60000);
    let response = await fetch(url, { signal, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const target = new URL(response.headers.get('location') ?? '', url);
      await response.body?.cancel();
      if (
        target.origin !== 'https://release-assets.githubusercontent.com' ||
        target.username ||
        target.password
      )
        throw Error('Unexpected release asset host.');
      response = await fetch(target, { signal, redirect: 'error' });
    }
    if (!response.ok || !response.body) throw Error('Unable to download this release asset.');
    const bytes = await readAsset(response);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256.toLowerCase())
      throw Error('The downloaded file did not match the SHA-256 checksum.');
    const machine = { arm64: 183, x64: 62 }[process.arch];
    if (
      bytes.length < 64 ||
      bytes.toString('hex', 0, 6) !== '7f454c460201' ||
      !machine ||
      bytes.readUInt16LE(18) !== machine
    )
      throw Error('Choose a standalone Linux executable for this executor architecture.');
    await writeFile(temporary, bytes, { flag: 'wx', mode: 0o755 });
    await link(temporary, join(directory, name));
    return { name };
  } finally {
    try {
      await rm(temporary, { force: true });
    } finally {
      installing = false;
    }
  }
}

async function readAsset(response) {
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > maxBytes) throw Error('Runtime binaries must be 64 MB or smaller.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}
