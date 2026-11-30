import { createHash } from 'node:crypto';
import { chmod, chown, lstat, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const root = '/workspace';
const state = '/state/owners.json';
const maxWorkspaceBytes = 256 * 1024 * 1024;

export async function initializeWorkspaceStore() {
  await mkdir(root, { recursive: true, mode: 0o711 });
  await mkdir(dirname(state), { recursive: true });
  await chmod(root, 0o711);
}

export async function workspace(id) {
  if (typeof id !== 'string' || id.length > 200) throw Error('A valid workflow ID is required.');
  const key = createHash('sha256').update(id).digest('hex');
  const owners = await readOwners();
  let owner = owners[key];
  if (!owner) {
    const used = new Set(Object.values(owners).map((value) => value.uid));
    let uid = 20000;
    while (used.has(uid) && uid < 60000) uid++;
    if (uid >= 60000) throw Error('No isolated workspace identities are available.');
    owner = { uid, gid: uid };
    owners[key] = owner;
    await writeFile(state, JSON.stringify(owners), { mode: 0o600 });
  }
  const dir = resolve(root, key);
  try {
    await stat(dir);
  } catch {
    await mkdir(dir, { mode: 0o700 });
  }
  await chown(dir, 0, 0);
  await chmod(dir, 0o700);
  await chown(dir, owner.uid, owner.gid);
  return { dir, ...owner };
}

export async function listFiles(workspace, path) {
  const target = await safeWorkspacePath(workspace.dir, path, true);
  return (await readdir(target, { withFileTypes: true })).slice(0, 100).map((entry) => ({
    name: entry.name,
    type: entry.isDirectory() ? 'directory' : 'file',
  }));
}

export async function readWorkspaceFile(workspace, path) {
  const file = await safeWorkspacePath(workspace.dir, path);
  const bytes = await readFile(file);
  if (bytes.length > 128 * 1024) throw Error('File is larger than 128 KB.');
  return { content: bytes.toString('utf8') };
}

export async function writeWorkspaceFile(workspace, path, content) {
  if (typeof content !== 'string' || Buffer.byteLength(content) > 128 * 1024)
    throw Error('File content must be at most 128 KB.');
  if ((await workspaceSize(workspace.dir)) + Buffer.byteLength(content) > maxWorkspaceBytes)
    throw Error('Workflow workspace reached its 256 MB limit.');
  const file = await safeWorkspacePath(workspace.dir, path, false, true);
  await writeFile(file, content, { mode: 0o600 });
  await chown(file, workspace.uid, workspace.gid);
  return { written: safeRelativePath(path) };
}

export async function safeWorkspacePath(dir, path, allowRoot = false, createParents = false) {
  const relative = safeRelativePath(path, allowRoot);
  const target = resolve(dir, relative);
  if (!target.startsWith(dir + '/') && target !== dir)
    throw Error('Path must stay inside this workflow workspace.');
  const parts = relative === '.' ? [] : relative.split('/');
  let cursor = dir;
  for (const part of parts.slice(0, createParents ? parts.length : parts.length - 1)) {
    cursor = resolve(cursor, part);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory())
        throw Error('Workspace paths cannot contain links.');
    } catch (error) {
      if (error?.code !== 'ENOENT' || !createParents) throw error;
      await mkdir(cursor, { mode: 0o700 });
      const owner = await ownerFor(dir);
      await chown(cursor, owner.uid, owner.gid);
    }
  }
  try {
    if ((await lstat(target)).isSymbolicLink()) throw Error('Workspace paths cannot be links.');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return target;
}

export async function workspaceSize(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    try {
      const file = resolve(dir, entry.name);
      total += entry.isDirectory() ? await workspaceSize(file) : (await lstat(file)).size;
    } catch {}
    if (total > maxWorkspaceBytes) break;
  }
  return total;
}

function safeRelativePath(value, allowRoot = false) {
  if (
    typeof value !== 'string' ||
    value.length > 500 ||
    value.startsWith('/') ||
    value.includes('\\')
  )
    throw Error('Use a relative workspace path.');
  const parts = value.split('/');
  if (parts.some((part) => part === '..' || part === '')) {
    if (!(allowRoot && value === '.')) throw Error('Invalid workspace path.');
  }
  return value;
}

async function readOwners() {
  try {
    return JSON.parse(await readFile(state, 'utf8'));
  } catch {
    return {};
  }
}

async function ownerFor(dir) {
  const key = dir.split('/').at(-1);
  const owner = (await readOwners())[key];
  if (!owner) throw Error('Workspace identity is missing.');
  return owner;
}
