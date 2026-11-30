import { DatabaseSync } from 'node:sqlite';
import { randomUUID, createHash } from 'node:crypto';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
  constants,
  openSync,
  closeSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
export function openArtifacts(path: string, directory: string) {
  const root = resolve(directory);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS stored_artifacts(id TEXT PRIMARY KEY,workflow TEXT NOT NULL,run TEXT NOT NULL,name TEXT NOT NULL,media TEXT NOT NULL,checksum TEXT NOT NULL,size INTEGER NOT NULL)',
  );
  function save(workflow: string, run: string, name: string, media: string, bytes: Buffer) {
    if (
      !workflow ||
      !run ||
      !name ||
      name.length > 255 ||
      /[\\/]/.test(name) ||
      name === '.' ||
      name === '..' ||
      bytes.length > 10 * 1024 * 1024
    )
      throw new Error('Invalid artifact');
    const id = randomUUID(),
      checksum = digest(bytes),
      file = join(root, id);
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
    try {
      db.prepare('INSERT INTO stored_artifacts VALUES(?,?,?,?,?,?,?)').run(
        id,
        workflow,
        run,
        name,
        media,
        checksum,
        bytes.length,
      );
    } catch (e) {
      unlinkSync(file);
      throw e;
    }
    return { id, checksum, size: bytes.length };
  }
  function get(workflow: string, id: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return undefined;
    const row = db
      .prepare('SELECT * FROM stored_artifacts WHERE workflow=? AND id=?')
      .get(workflow, id);
    if (!row) return undefined;
    const fd = openSync(join(root, id), constants.O_RDONLY | constants.O_NOFOLLOW);
    let bytes: Buffer;
    try {
      bytes = readFileSync(fd);
    } finally {
      closeSync(fd);
    }
    if (digest(bytes) !== row.checksum || bytes.length !== row.size)
      throw new Error('Artifact integrity failure');
    return { metadata: row, bytes };
  }
  function list(workflow: string) {
    return db
      .prepare(
        'SELECT id,run,name,media,checksum,size FROM stored_artifacts WHERE workflow=? ORDER BY rowid DESC LIMIT 100',
      )
      .all(workflow);
  }
  return { save, get, list, close: () => db.close() };
}
