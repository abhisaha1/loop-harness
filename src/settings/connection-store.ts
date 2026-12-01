import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { validateModel } from '../opencode-provider';
import { transaction } from '../scheduler/transaction';

export const connectionId = /^[a-z0-9][a-z0-9-]{0,47}$/;
const assignment = z.union([z.literal(''), z.string().regex(connectionId)]);
const roles = z
  .object({
    planner: assignment,
    execution: assignment,
    judge: assignment,
    summarizer: assignment.optional(),
    handoffMapper: assignment.optional(),
  })
  .strict();
const connection = z
  .object({
    name: z.string().trim().min(1).max(80),
    baseUrl: z.string().max(512),
    model: z.string().max(160),
    requiresKey: z.boolean(),
  })
  .strict();

export const openCodeBase = 'https://opencode.ai/inference/openai/v1';
export type ConnectionRole = keyof z.infer<typeof roles>;
export type DefaultConnectionRole = Exclude<ConnectionRole, 'summarizer' | 'handoffMapper'>;

export function openConnectionStore(path: string, allowed: string) {
  const db = new DatabaseSync(path);
  const origins = new Set([
    'https://api.openai.com',
    ...allowed.split(',').map((item) => item.trim()),
  ]);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS provider_connections(id TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS provider_connection_roles(role TEXT PRIMARY KEY, connection TEXT NOT NULL);`);
  function get(id: string) {
    const row = db.prepare('SELECT value FROM provider_connections WHERE id=?').get(id);
    return row && { id, ...connection.parse(JSON.parse(String(row.value))) };
  }
  function assigned(name: ConnectionRole) {
    const row = db
      .prepare('SELECT connection FROM provider_connection_roles WHERE role=?')
      .get(name);
    return row ? String(row.connection) : undefined;
  }
  function role(name: DefaultConnectionRole) {
    return assigned(name) ?? (name === 'judge' ? assigned('execution') : undefined) ?? 'opencode';
  }
  function list() {
    return db
      .prepare('SELECT id FROM provider_connections ORDER BY id')
      .all()
      .map((row) => get(String(row.id))!);
  }
  function allowedUrl(value: string) {
    const url = new URL(value.trim());
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !origins.has(url.origin)
    )
      throw Error('Use an approved provider origin with no credentials, query, or fragment.');
    return url.toString().replace(/\/+$/, '');
  }
  function save(id: string, input: unknown, hasKey: () => boolean) {
    if (!connectionId.test(id) || id === 'opencode') throw Error('Choose a valid connection ID.');
    const parsed = connection.parse(input);
    const value = {
      ...parsed,
      baseUrl: allowedUrl(parsed.baseUrl),
      model: validateModel(parsed.model),
    };
    transaction(db, () => {
      const previous = get(id);
      if (previous && previous.baseUrl !== value.baseUrl && hasKey())
        throw Error('Remove the saved key before changing this connection’s API URL.');
      db.prepare(
        `INSERT INTO provider_connections VALUES(?,?)
        ON CONFLICT(id) DO UPDATE SET value=excluded.value`,
      ).run(id, JSON.stringify(value));
    });
  }
  function saveRoles(input: unknown) {
    const value = roles.parse(input);
    transaction(db, () => {
      for (const [name, id] of Object.entries(value)) {
        if (id === undefined) continue;
        if (!id) {
          db.prepare('DELETE FROM provider_connection_roles WHERE role=?').run(name);
          continue;
        }
        if (id !== 'opencode' && !get(id)) throw Error('Choose an existing provider connection.');
        db.prepare(
          `INSERT INTO provider_connection_roles VALUES(?,?)
          ON CONFLICT(role) DO UPDATE SET connection=excluded.connection`,
        ).run(name, id);
      }
    });
  }
  return { get, list, role, assigned, allowedUrl, save, saveRoles, close: () => db.close() };
}
