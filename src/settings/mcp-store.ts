import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { transaction } from '../scheduler/transaction';

export const mcpToolName = /^[a-zA-Z0-9_.-]{1,128}$/;
const mcpTool = z.object({
  name: z.string().regex(mcpToolName),
  description: z.string().max(800),
  parameters: z.record(z.unknown()),
});
const serverValue = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().max(512),
  enabled: z.boolean(),
  selected: z.array(z.string().regex(mcpToolName)).max(32),
  tools: z.array(mcpTool).max(128),
  revision: z.number().int().nonnegative(),
});
export type McpTool = z.infer<typeof mcpTool>;
export type McpServer = { id: string } & z.infer<typeof serverValue>;

export function openMcpStore(path: string, allowed: string) {
  const db = new DatabaseSync(path);
  const origins = allowed
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS mcp_connections(id TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  function endpoint(value: string) {
    const url = new URL(value.trim());
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !origins.includes(url.origin)
    )
      throw Error('Use an approved MCP origin without credentials, a query, or a fragment.');
    return url;
  }
  function get(id: string): McpServer | undefined {
    const row = db.prepare('SELECT value FROM mcp_connections WHERE id=?').get(id);
    return row && { id, ...serverValue.parse(JSON.parse(String(row.value))) };
  }
  function list() {
    return db
      .prepare('SELECT id FROM mcp_connections ORDER BY rowid DESC')
      .all()
      .map(({ id }) => get(String(id))!);
  }
  function add(name: string, url: string) {
    const id = randomBytes(8).toString('hex');
    const value = serverValue.parse({
      name,
      url: endpoint(url).toString(),
      enabled: false,
      selected: [],
      tools: [],
      revision: 0,
    });
    transaction(db, () => {
      if (Number(db.prepare('SELECT COUNT(*) AS count FROM mcp_connections').get()?.count) >= 20)
        throw Error('This instance already has 20 MCP connections.');
      db.prepare('INSERT INTO mcp_connections VALUES(?,?)').run(id, JSON.stringify(value));
    });
    return { id, ...value };
  }
  function change(id: string, revision: number, patch: (server: McpServer) => Partial<McpServer>) {
    return transaction(db, () => {
      const current = get(id);
      if (!current) throw Error('MCP connection not found.');
      if (current.revision !== revision) throw Error('This connection changed. Reload Settings.');
      const next = serverValue.parse({ ...current, ...patch(current), revision: revision + 1 });
      db.prepare('UPDATE mcp_connections SET value=? WHERE id=?').run(JSON.stringify(next), id);
      return { id, ...next };
    });
  }
  function select(id: string, revision: number, enabled: boolean, selected: string[]) {
    return change(id, revision, (server) => {
      const names = [...new Set(selected)];
      if (names.some((name) => !server.tools.some((tool) => tool.name === name)))
        throw Error('Discover these tools before enabling them.');
      if (enabled && !names.length)
        throw Error('Select at least one tool to enable the connection.');
      return { enabled, selected: names };
    });
  }
  function discover(id: string, revision: number, tools: McpTool[]) {
    return change(id, revision, (current) => {
      const selected = current.selected.filter(
        (name) =>
          JSON.stringify(current.tools.find((tool) => tool.name === name)) ===
          JSON.stringify(tools.find((tool) => tool.name === name)),
      );
      return { tools, selected, enabled: current.enabled && selected.length > 0 };
    });
  }
  function remove(id: string) {
    db.prepare('DELETE FROM mcp_connections WHERE id=?').run(id);
  }
  return { origins, endpoint, get, list, add, select, discover, remove, close: () => db.close() };
}
